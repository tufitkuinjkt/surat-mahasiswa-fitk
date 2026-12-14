"""Pure-Python QR Code (ISO 18004 Byte Mode, Versions 1-8 Level M) and PDF 1.4 generator.

Zero external dependencies — uses Python 3 standard library only so the local
prototype runs anywhere and produces crisp vector QR SVG, HTML previews, and
valid downloadable .pdf files inside local_drive.
"""

from __future__ import annotations

import re
import zlib
import html
from typing import Any, Dict, List, Optional, Tuple


# ---------------------------------------------------------------------------
# Pure-Python QR Code Encoder (Versions 1..8, Error Correction Level M)
# ---------------------------------------------------------------------------

# (version, total_data_cw, ec_cw_per_block, g1_blocks, g1_data_cw, g2_blocks, g2_data_cw, align_centers)
_QR_SPEC_M: List[Tuple[int, int, int, int, int, int, int, List[int]]] = [
    (1, 16, 10, 1, 16, 0, 0, []),
    (2, 28, 16, 1, 28, 0, 0, [6, 18]),
    (3, 44, 26, 1, 44, 0, 0, [6, 22]),
    (4, 64, 18, 2, 32, 0, 0, [6, 26]),
    (5, 86, 24, 2, 43, 0, 0, [6, 30]),
    (6, 108, 16, 4, 27, 0, 0, [6, 34]),
    (7, 124, 18, 4, 31, 0, 0, [6, 22, 38]),
    (8, 154, 22, 2, 38, 2, 39, [6, 24, 42]),
]

_GF_EXP = [0] * 512
_GF_LOG = [0] * 256


def _init_gf() -> None:
    x = 1
    for i in range(255):
        _GF_EXP[i] = x
        _GF_LOG[x] = i
        x <<= 1
        if x & 0x100:
            x ^= 0x11D
    for i in range(255, 512):
        _GF_EXP[i] = _GF_EXP[i - 255]


_init_gf()


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_gen_poly(deg: int) -> List[int]:
    poly = [1]
    for i in range(deg):
        nxt = [0] * (len(poly) + 1)
        g = _GF_EXP[i]
        for j, coef in enumerate(poly):
            nxt[j] ^= coef
            nxt[j + 1] ^= _gf_mul(coef, g)
        poly = nxt
    return poly


def _rs_encode(data: List[int], ec_len: int) -> List[int]:
    gen = _rs_gen_poly(ec_len)
    res = list(data) + [0] * ec_len
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(1, len(gen)):
                res[i + j] ^= _gf_mul(gen[j], coef)
    return res[len(data):]


def _pick_version(byte_len: int) -> Tuple[int, int, int, int, int, int, int, List[int]]:
    # Byte mode overhead: 4 bits mode + 8 bits len (for versions 1..9) + 4 bits terminator
    for spec in _QR_SPEC_M:
        _, total_dc, *_ = spec
        if 12 + byte_len * 8 <= total_dc * 8:
            return spec
    return _QR_SPEC_M[-1]


def _encode_data_bits(payload: bytes, version_spec: Tuple[int, int, int, int, int, int, int, List[int]]) -> List[int]:
    _, total_dc, ec_len, g1_b, g1_dc, g2_b, g2_dc, _ = version_spec
    max_bytes = total_dc - 2  # safe room for mode(4)+len(8)
    payload = payload[:max_bytes]

    bits: List[int] = []

    def push(val: int, width: int) -> None:
        for shift in range(width - 1, -1, -1):
            bits.append((val >> shift) & 1)

    push(0b0100, 4)  # Byte mode
    push(len(payload), 8)
    for b in payload:
        push(b, 8)

    cap_bits = total_dc * 8
    term = min(4, cap_bits - len(bits))
    push(0, term)
    while len(bits) % 8 != 0:
        bits.append(0)

    pad_bytes = [0xEC, 0x11]
    pad_idx = 0
    while len(bits) < cap_bits:
        push(pad_bytes[pad_idx % 2], 8)
        pad_idx += 1

    codewords = []
    for i in range(0, len(bits), 8):
        val = 0
        for b in bits[i:i + 8]:
            val = (val << 1) | b
        codewords.append(val)

    # Split into blocks and compute RS EC
    data_blocks: List[List[int]] = []
    ec_blocks: List[List[int]] = []
    pos = 0
    for _ in range(g1_b):
        blk = codewords[pos:pos + g1_dc]
        pos += g1_dc
        data_blocks.append(blk)
        ec_blocks.append(_rs_encode(blk, ec_len))
    for _ in range(g2_b):
        blk = codewords[pos:pos + g2_dc]
        pos += g2_dc
        data_blocks.append(blk)
        ec_blocks.append(_rs_encode(blk, ec_len))

    interleaved: List[int] = []
    max_dc = max(g1_dc, g2_dc)
    for i in range(max_dc):
        for blk in data_blocks:
            if i < len(blk):
                interleaved.append(blk[i])
    for i in range(ec_len):
        for eblk in ec_blocks:
            interleaved.append(eblk[i])

    out_bits: List[int] = []
    for cw in interleaved:
        for shift in range(7, -1, -1):
            out_bits.append((cw >> shift) & 1)
    # Remainder bits for versions 2..6 = 7, versions 7..8 = 0
    ver = version_spec[0]
    rem = 7 if 2 <= ver <= 6 else 0
    out_bits.extend([0] * rem)
    return out_bits


def _format_bits(ec_level_bits: int, mask_id: int) -> int:
    # EC level M = 0b00
    data = (ec_level_bits << 3) | mask_id
    rem = data << 10
    gen = 0b10100110111
    for i in range(14, 9, -1):
        if rem & (1 << i):
            rem ^= gen << (i - 10)
    raw = ((data << 10) | rem) ^ 0b101010000010010
    return raw


def _version_bits(ver: int) -> int:
    rem = ver << 12
    gen = 0b1111100100101
    for i in range(17, 11, -1):
        if rem & (1 << i):
            rem ^= gen << (i - 12)
    return (ver << 12) | rem


def _build_qr_matrix(text: str) -> List[List[int]]:
    payload = text.encode("utf-8")
    spec = _pick_version(len(payload))
    ver, *_, align_centers = spec
    size = 17 + ver * 4

    grid: List[List[Optional[int]]] = [[None] * size for _ in range(size)]
    is_func: List[List[bool]] = [[False] * size for _ in range(size)]

    def set_func(r: int, c: int, val: int) -> None:
        if 0 <= r < size and 0 <= c < size:
            grid[r][c] = val
            is_func[r][c] = True

    def add_finder(r0: int, c0: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if not (0 <= r < size and 0 <= c < size):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    set_func(r, c, 0)
                elif dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4):
                    set_func(r, c, 1)
                else:
                    set_func(r, c, 0)

    add_finder(0, 0)
    add_finder(0, size - 7)
    add_finder(size - 7, 0)

    # Alignment patterns
    for ar in align_centers:
        for ac in align_centers:
            if (ar == 6 and ac == 6) or (ar == 6 and ac == size - 7) or (ar == size - 7 and ac == 6):
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    val = 1 if (abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)) else 0
                    set_func(ar + dr, ac + dc, val)

    # Timing patterns
    for i in range(8, size - 8):
        v = 1 if i % 2 == 0 else 0
        if not is_func[6][i]:
            set_func(6, i, v)
        if not is_func[i][6]:
            set_func(i, 6, v)

    # Dark module
    set_func(4 * ver + 9, 8, 1)

    # Reserve format info areas
    for i in range(9):
        if not is_func[8][i]:
            set_func(8, i, 0)
        if not is_func[i][8]:
            set_func(i, 8, 0)
    for i in range(8):
        if not is_func[8][size - 1 - i]:
            set_func(8, size - 1 - i, 0)
    for i in range(7):
        if not is_func[size - 1 - i][8]:
            set_func(size - 1 - i, 8, 0)

    # Reserve version info if ver >= 7
    if ver >= 7:
        vb = _version_bits(ver)
        for i in range(18):
            bit = (vb >> i) & 1
            r = i // 3
            c = size - 11 + (i % 3)
            set_func(r, c, bit)
            set_func(c, r, bit)

    # Place data bits in zig-zag
    bits = _encode_data_bits(payload, spec)
    bit_idx = 0
    col = size - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if upward else range(size)
        for r in rows:
            for dc in (0, -1):
                cc = col + dc
                if not is_func[r][cc]:
                    val = bits[bit_idx] if bit_idx < len(bits) else 0
                    grid[r][cc] = val
                    bit_idx += 1
        upward = not upward
        col -= 2

    def mask_fn(mid: int, r: int, c: int) -> bool:
        if mid == 0:
            return (r + c) % 2 == 0
        if mid == 1:
            return r % 2 == 0
        if mid == 2:
            return c % 3 == 0
        if mid == 3:
            return (r + c) % 3 == 0
        if mid == 4:
            return ((r // 2) + (c // 3)) % 2 == 0
        if mid == 5:
            return ((r * c) % 2) + ((r * c) % 3) == 0
        if mid == 6:
            return (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
        return (((r + c) % 2) + ((r * c) % 3)) % 2 == 0

    def apply_mask_and_score(mid: int) -> Tuple[int, List[List[int]]]:
        m = [[0] * size for _ in range(size)]
        for r in range(size):
            for c in range(size):
                v = grid[r][c] or 0
                if not is_func[r][c] and mask_fn(mid, r, c):
                    v ^= 1
                m[r][c] = v

        # Write format info (EC Level M = 0b00)
        fb = _format_bits(0b00, mid)
        for i in range(6):
            m[8][i] = (fb >> (14 - i)) & 1
            m[size - 1 - i][8] = (fb >> i) & 1
        m[8][7] = (fb >> 8) & 1
        m[8][8] = (fb >> 7) & 1
        m[7][8] = (fb >> 6) & 1
        for i in range(6):
            m[5 - i][8] = (fb >> (5 - i)) & 1
        for i in range(8):
            m[8][size - 8 + i] = (fb >> (7 - i)) & 1
        m[size - 7][8] = (fb >> 6) & 1

        # Evaluate basic penalty (runs + 2x2 blocks + dark balance)
        pen = 0
        for r in range(size):
            run = 1
            for c in range(1, size):
                if m[r][c] == m[r][c - 1]:
                    run += 1
                    if run == 5:
                        pen += 3
                    elif run > 5:
                        pen += 1
                else:
                    run = 1
        for c in range(size):
            run = 1
            for r in range(1, size):
                if m[r][c] == m[r - 1][c]:
                    run += 1
                    if run == 5:
                        pen += 3
                    elif run > 5:
                        pen += 1
                else:
                    run = 1
        for r in range(size - 1):
            for c in range(size - 1):
                s = m[r][c] + m[r][c + 1] + m[r + 1][c] + m[r + 1][c + 1]
                if s in (0, 4):
                    pen += 3
        dark = sum(sum(row) for row in m)
        pct = abs((dark * 100 // (size * size)) - 50) // 5
        pen += pct * 10
        return pen, m

    best_mat = None
    best_pen = 10**9
    for mid in range(8):
        p, mat = apply_mask_and_score(mid)
        if p < best_pen:
            best_pen = p
            best_mat = mat
    return best_mat or [[0]]


def render_qr_svg(text: str, pixel_size: int = 136, fg: str = "#000000") -> str:
    """Return an inline SVG QR code string."""
    mat = _build_qr_matrix(text)
    n = len(mat)
    quiet = 2
    total = n + quiet * 2
    rects = []
    for r in range(n):
        for c in range(n):
            if mat[r][c]:
                rects.append(f'<rect x="{c + quiet}" y="{r + quiet}" width="1" height="1"/>')
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {total}" '
        f'width="{pixel_size}" height="{pixel_size}" shape-rendering="crispEdges">'
        f'<rect width="{total}" height="{total}" fill="#ffffff"/>'
        f'<g fill="{html.escape(fg)}">{"".join(rects)}</g></svg>'
    )


# ---------------------------------------------------------------------------
# Pure-Python PDF 1.4 Generator (A4, FITK Kop, Accent Color, Tables, Vector QR)
# ---------------------------------------------------------------------------

def _hex_to_rgb_floats(hex_color: str) -> Tuple[float, float, float]:
    h = (hex_color or "#1d4ed8").strip().lstrip("#")
    if len(h) != 6:
        h = "1d4ed8"
    try:
        r = int(h[0:2], 16) / 255.0
        g = int(h[2:4], 16) / 255.0
        b = int(h[4:6], 16) / 255.0
        return r, g, b
    except Exception:
        return 0.11, 0.31, 0.85


def _pdf_escape(s: str) -> str:
    # Map non-latin1 characters safely to ASCII/Latin-1
    clean = (
        str(s or "")
        .replace("\u2019", "'")
        .replace("\u2018", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2013", "-")
        .replace("\u2014", "-")
        .replace("\u2192", "->")
    )
    clean = clean.encode("latin-1", "replace").decode("latin-1")
    return clean.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _wrap_text(text: str, max_chars: int) -> List[str]:
    lines: List[str] = []
    for raw_para in str(text or "").split("\n"):
        para = raw_para.strip()
        if not para:
            lines.append("")
            continue
        words = para.split(" ")
        cur = ""
        for w in words:
            if not cur:
                cur = w
            elif len(cur) + 1 + len(w) <= max_chars:
                cur += " " + w
            else:
                lines.append(cur)
                cur = w
        if cur:
            lines.append(cur)
    return lines


def generate_letter_pdf_bytes(doc: Dict) -> bytes:
    """Generate a valid multi-page A4 PDF 1.4 binary for an official FITK letter."""
    W, H = 595.28, 841.89
    margin_l, margin_r = 58.0, 58.0
    accent_r, accent_g, accent_b = _hex_to_rgb_floats(doc.get("theme_color_hex", "#1d4ed8"))
    accent_style = doc.get("accent_style", "RIBBON")

    pages_cmds: List[List[str]] = []

    def new_page() -> List[str]:
        cmds: List[str] = []
        # FITK Kop Surat Header
        cmds.append("0 0 0 rg")
        cmds.append(f"{accent_r:.3f} {accent_g:.3f} {accent_b:.3f} RG")
        # Emblem placeholder badge on top-left
        cmds.append(f"{accent_r:.3f} {accent_g:.3f} {accent_b:.3f} rg")
        cmds.append(f"58 {H-92:.2f} 52 52 re f")
        cmds.append("1 1 1 rg")
        cmds.append(f"BT /F2 14 Tf 70 {H-64:.2f} Td (UIN) Tj ET")
        cmds.append(f"BT /F2 8 Tf 72 {H-78:.2f} Td (FITK) Tj ET")
        cmds.append("0 0 0 rg")

        # Kop Header Texts
        hdr_lines = [
            ("KEMENTERIAN AGAMA", 11, True, H - 46),
            ("UNIVERSITAS ISLAM NEGERI (UIN)", 11.5, True, H - 60),
            ("SYARIF HIDAYATULLAH JAKARTA", 11.5, True, H - 74),
            ("FAKULTAS ILMU TARBIYAH DAN KEGURUAN", 12, True, H - 89),
        ]
        for txt, sz, bold, yy in hdr_lines:
            font = "/F2" if bold else "/F1"
            approx_w = len(txt) * sz * 0.56
            xx = max(125.0, 120.0 + (W - 120.0 - margin_r - approx_w) / 2.0)
            cmds.append(f"BT {font} {sz} Tf {xx:.2f} {yy:.2f} Td ({_pdf_escape(txt)}) Tj ET")

        cmds.append(f"BT /F1 7.5 Tf 58 {H-103:.2f} Td (Jl. Ir. H. Juanda No. 95 Ciputat 15412, Indonesia) Tj ET")
        cmds.append(f"BT /F1 7.5 Tf 285 {H-103:.2f} Td (Telp. \\(62-21\\) 740 1925 | Website: https://fitk.uinjkt.ac.id) Tj ET")

        # Double Accent Line
        cmds.append(f"{accent_r:.3f} {accent_g:.3f} {accent_b:.3f} RG")
        cmds.append(f"2.2 w 58 {H-110:.2f} m {W-58:.2f} {H-110:.2f} l S")
        cmds.append(f"0.8 w 58 {H-113.5:.2f} m {W-58:.2f} {H-113.5:.2f} l S")

        # Footer Badges + Accent Ribbon
        cmds.append("0.35 0.35 0.35 rg")
        cmds.append(f"BT /F1 7 Tf 58 26 Td (Kemenag | UIN Jakarta | BLU | LAMDIK | ACQUIN  -  Verifikasi Digital: {_pdf_escape(doc.get('nomor_ajuan', ''))}) Tj ET")
        if accent_style == "RIBBON":
            cmds.append(f"{accent_r:.3f} {accent_g:.3f} {accent_b:.3f} rg")
            cmds.append(f"390 12 195 30 re f")
            cmds.append(f"{W-16:.2f} 42 4 95 re f")
            cmds.append("1 1 1 rg")
            cmds.append("BT /F2 7 Tf 402 29 Td (FAKULTAS ILMU TARBIYAH DAN KEGURUAN) Tj ET")
            cmds.append("BT /F1 6.8 Tf 418 19 Td (UIN SYARIF HIDAYATULLAH JAKARTA) Tj ET")
        cmds.append("0 0 0 rg")
        pages_cmds.append(cmds)
        return cmds

    cmds = new_page()
    y = H - 138.0

    def ensure_space(needed: float) -> None:
        nonlocal cmds, y
        if y - needed < 75.0:
            cmds = new_page()
            y = H - 138.0

    layout_type = doc.get("layout_type", "SURAT_KETERANGAN")
    nomor_surat = doc.get("nomor_surat", "B-000/F1/KM.01.3/XII/2026")
    tanggal_surat = doc.get("tanggal_surat", "9 Desember 2026")
    title = doc.get("title", "SURAT KETERANGAN")

    if layout_type == "SURAT_PENGANTAR":
        # Official correspondence header (Nomor / Lamp / Hal + Jakarta, Tanggal)
        cmds.append(f"BT /F1 10.5 Tf {margin_l:.2f} {y:.2f} Td (Nomor   : {_pdf_escape(nomor_surat)}) Tj ET")
        cmds.append(f"BT /F1 10.5 Tf 385 {y:.2f} Td (Jakarta, {_pdf_escape(tanggal_surat)}) Tj ET")
        y -= 15
        cmds.append(f"BT /F1 10.5 Tf {margin_l:.2f} {y:.2f} Td (Lamp    : {_pdf_escape(doc.get('lampiran', '1 Lembar'))}) Tj ET")
        y -= 15
        cmds.append(f"BT /F2 10.5 Tf {margin_l:.2f} {y:.2f} Td (Hal     : {_pdf_escape(doc.get('hal', title))}) Tj ET")
        y -= 24
    else:
        # Centered Title + Nomor
        tw = len(title) * 13 * 0.56
        tx = max(margin_l, (W - tw) / 2.0)
        cmds.append(f"BT /F2 13 Tf {tx:.2f} {y:.2f} Td ({_pdf_escape(title)}) Tj ET")
        cmds.append(f"0 0 0 RG 1 w {tx:.2f} {y-3:.2f} m {tx+tw:.2f} {y-3:.2f} l S")
        y -= 17
        nt = f"Nomor: {nomor_surat}"
        nw = len(nt) * 10.5 * 0.52
        nx = max(margin_l, (W - nw) / 2.0)
        cmds.append(f"BT /F1 10.5 Tf {nx:.2f} {y:.2f} Td ({_pdf_escape(nt)}) Tj ET")
        y -= 24

    # Opening / Recipient paragraphs
    for p in doc.get("intro_paragraphs", []):
        for ln in _wrap_text(p, 82):
            ensure_space(16)
            if ln:
                cmds.append(f"BT /F1 10.5 Tf {margin_l:.2f} {y:.2f} Td ({_pdf_escape(ln)}) Tj ET")
            y -= 14.5
        y -= 4

    # Key-Value Identity Table
    kv_rows = doc.get("kv_rows", [])
    if kv_rows:
        y -= 2
        for lbl, val in kv_rows:
            wrapped_val = _wrap_text(str(val or "-"), 52) or ["-"]
            ensure_space(15 * len(wrapped_val) + 4)
            cmds.append(f"BT /F1 10.5 Tf {margin_l + 14:.2f} {y:.2f} Td ({_pdf_escape(lbl)}) Tj ET")
            cmds.append(f"BT /F1 10.5 Tf {margin_l + 150:.2f} {y:.2f} Td (:) Tj ET")
            for idx_v, vline in enumerate(wrapped_val):
                font_v = "/F2" if idx_v == 0 and lbl in ("Nama", "Nama Lengkap", "Judul Penelitian", "Judul Skripsi", "Judul") else "/F1"
                cmds.append(f"BT {font_v} 10.5 Tf {margin_l + 162:.2f} {y:.2f} Td ({_pdf_escape(vline)}) Tj ET")
                y -= 14.5
        y -= 6

    # Optional Dynamic Attachment Table helper (smart column widths + inline or post-body placement)
    table_data = doc.get("table_data")
    table_key = str((table_data or {}).get("key") or "").strip()
    placed_inline_table = False

    def draw_attachment_table_block(tdata: Dict[str, Any], with_heading: bool = True) -> None:
        nonlocal cmds, y
        headers = tdata.get("headers", [])
        rows = tdata.get("rows", [])
        if not rows or not headers:
            return
        tbl_margin = 85.04  # 3 cm left & right balanced table margins
        usable_w = W - tbl_margin * 2
        ncols = max(1, len(headers))

        # Smart proportional column widths preventing mid-word breaks on headers/codes
        mins: List[float] = []
        ideals: List[float] = []
        for ci in range(ncols):
            h_txt = str(headers[ci]).strip() if ci < len(headers) else ""
            if ci == 0 and h_txt.lower() == "no":
                mins.append(24.0)
                ideals.append(28.0)
                continue
            h_words = [w for w in h_txt.split() if w]
            max_h_word = max((len(w) for w in h_words), default=2)
            min_hdr_w = max_h_word * 5.0 + 10.0

            max_len = len(h_txt)
            max_word = max_h_word
            has_spaces = " " in h_txt
            for r in rows[:35]:
                if ci < len(r):
                    val = str(r[ci] or "").strip()
                    max_len = max(max_len, len(val))
                    if " " in val:
                        has_spaces = True
                    for w in val.split():
                        max_word = max(max_word, len(w))
            capped_tok = min(18, max_word)
            min_data_w = (
                min(94.0, max(34.0, max_len * 5.2 + 12.0))
                if (not has_spaces and max_len <= 16)
                else min(86.0, max(34.0, capped_tok * 4.8 + 11.0))
            )
            mw = max(32.0, min_hdr_w, min_data_w)
            eff_len = max(len(h_txt), min(46, max_len))
            iw = max(mw, min(185.0, eff_len * 4.2 + 14.0))
            mins.append(mw)
            ideals.append(iw)

        sum_min = sum(mins) or 1.0
        if sum_min >= usable_w:
            col_widths = [(m / sum_min) * usable_w for m in mins]
        else:
            extra_avail = usable_w - sum_min
            extra_wanted = [max(0.5, ideals[i] - mins[i]) for i in range(ncols)]
            sum_extra = sum(extra_wanted) or 1.0
            col_widths = [mins[i] + (extra_wanted[i] / sum_extra) * extra_avail for i in range(ncols)]

        col_x = [tbl_margin]
        for cw in col_widths[:-1]:
            col_x.append(col_x[-1] + cw)

        wrapped_headers = [
            _wrap_text(str(headers[ci]), max(3, int((col_widths[ci] - 8) / 4.2))) or [""]
            for ci in range(ncols)
        ]
        header_lines = max((len(hw) for hw in wrapped_headers), default=1)
        header_h = 8.0 + 10.0 * header_lines

        first_row = rows[0]
        first_wrapped = [
            _wrap_text(str(first_row[ci]) if ci < len(first_row) else "", max(3, int((col_widths[ci] - 8) / 4.1))) or [""]
            for ci in range(ncols)
        ]
        first_row_h = 8.0 + 10.0 * max((len(cl) for cl in first_wrapped), default=1)
        min_need = header_h + first_row_h + (28.0 if with_heading else 8.0)

        if y - min_need < 65:
            cmds = new_page()
            y = H - 138.0
            if with_heading:
                cmds.append(f"BT /F1 10 Tf {tbl_margin:.2f} {y:.2f} Td (Lampiran Surat Nomor : {_pdf_escape(nomor_surat)}) Tj ET")
                y -= 14
                cmds.append(f"BT /F2 10 Tf {tbl_margin:.2f} {y:.2f} Td (Hal : {_pdf_escape(doc.get('hal', title))}) Tj ET")
                y -= 20
        elif with_heading:
            y -= 8

        if with_heading:
            table_title = tdata.get("title", "Daftar Lampiran Anggota")
            cmds.append(f"BT /F2 10 Tf {tbl_margin:.2f} {y:.2f} Td ({_pdf_escape(table_title)}) Tj ET")
            y -= 14

        def draw_table_header() -> None:
            nonlocal y
            cmds.append("0.90 0.91 0.92 rg")
            cmds.append(f"{tbl_margin:.2f} {y - header_h:.2f} {usable_w:.2f} {header_h:.2f} re f")
            cmds.append("0.40 0.45 0.52 RG 0.5 w")
            cmds.append(f"{tbl_margin:.2f} {y - header_h:.2f} {usable_w:.2f} {header_h:.2f} re S")
            for cx_line in col_x[1:]:
                cmds.append(f"{cx_line:.2f} {y:.2f} m {cx_line:.2f} {y - header_h:.2f} l S")
            cmds.append("0 0 0 rg")
            for ci, hlines in enumerate(wrapped_headers):
                hx = col_x[ci] + 4.0
                for li, hline in enumerate(hlines):
                    cmds.append(f"BT /F2 7.5 Tf {hx:.2f} {y - 11.0 - li * 9.5:.2f} Td ({_pdf_escape(hline)}) Tj ET")
            y -= header_h

        draw_table_header()
        for r_idx, row in enumerate(rows):
            wrapped_cells = [
                _wrap_text(str(row[ci]) if ci < len(row) else "", max(3, int((col_widths[ci] - 8) / 4.1))) or [""]
                for ci in range(ncols)
            ]
            row_lines = max((len(cl) for cl in wrapped_cells), default=1)
            row_h = 8.0 + 10.0 * row_lines
            if y - row_h < 65:
                cmds = new_page()
                y = H - 138.0
                draw_table_header()
            if r_idx % 2 == 1:
                cmds.append("0.97 0.98 0.99 rg")
                cmds.append(f"{tbl_margin:.2f} {y - row_h:.2f} {usable_w:.2f} {row_h:.2f} re f")
            cmds.append("0.45 0.50 0.56 RG 0.5 w")
            cmds.append(f"{tbl_margin:.2f} {y - row_h:.2f} {usable_w:.2f} {row_h:.2f} re S")
            for cx_line in col_x[1:]:
                cmds.append(f"{cx_line:.2f} {y:.2f} m {cx_line:.2f} {y - row_h:.2f} l S")
            cmds.append("0 0 0 rg")
            for ci, clines in enumerate(wrapped_cells):
                cx = col_x[ci] + 4.0
                for li, cline in enumerate(clines):
                    cmds.append(f"BT /F1 7.5 Tf {cx:.2f} {y - 11.0 - li * 9.5:.2f} Td ({_pdf_escape(cline)}) Tj ET")
            y -= row_h
        y -= 10

    # Body paragraphs (supporting inline {{Nama Tabel}} placeholder!)
    for p in doc.get("body_paragraphs", []):
        p_str = str(p or "").strip()
        if table_data and table_key and re.fullmatch(rf"\{{\{{\s*{re.escape(table_key)}\s*\}}\}}", p_str, flags=re.IGNORECASE):
            draw_attachment_table_block(table_data, with_heading=False)
            placed_inline_table = True
            continue
        for ln in _wrap_text(p, 82):
            ensure_space(16)
            if ln:
                cmds.append(f"BT /F1 10.5 Tf {margin_l:.2f} {y:.2f} Td ({_pdf_escape(ln)}) Tj ET")
            y -= 14.5
        y -= 5

    # Signature + QR Block
    ensure_space(125)
    y -= 8
    qr_url = doc.get("qr_url", "")
    if qr_url:
        mat = _build_qr_matrix(qr_url)
        n = len(mat)
        qr_box = 78.0
        cell = qr_box / n
        qx0 = margin_l + 6
        qy0 = y - qr_box
        cmds.append("0 0 0 rg")
        for r in range(n):
            for c in range(n):
                if mat[r][c]:
                    rx = qx0 + c * cell
                    ry = qy0 + (n - 1 - r) * cell
                    cmds.append(f"{rx:.2f} {ry:.2f} {cell+0.05:.2f} {cell+0.05:.2f} re f")

    signer = doc.get("signer", {})
    sx = 315.0
    sy = y
    if layout_type != "SURAT_PENGANTAR":
        cmds.append(f"BT /F1 10 Tf {sx:.2f} {sy:.2f} Td (Jakarta, {_pdf_escape(tanggal_surat)}) Tj ET")
        sy -= 14
    if signer.get("a_n"):
        cmds.append(f"BT /F1 10 Tf {sx:.2f} {sy:.2f} Td ({_pdf_escape(signer['a_n'])}) Tj ET")
        sy -= 13
    for jline in _wrap_text(signer.get("jabatan", ""), 36):
        cmds.append(f"BT /F1 10 Tf {sx:.2f} {sy:.2f} Td ({_pdf_escape(jline)}) Tj ET")
        sy -= 13

    if signer.get("signature_mode") == "TTD_STEMPEL":
        cmds.append(f"{accent_r:.3f} {accent_g:.3f} {accent_b:.3f} RG 1 w")
        cmds.append(f"BT /F3 8 Tf {sx + 10:.2f} {sy - 18:.2f} Td ([Ditandatangani & Distempel Resmi]) Tj ET")
        cmds.append("0 0 0 RG")
        sy -= 42
    else:
        sy -= 34

    cmds.append(f"BT /F2 10 Tf {sx:.2f} {sy:.2f} Td ({_pdf_escape(signer.get('nama', ''))}) Tj ET")
    sy -= 13
    cmds.append(f"BT /F1 9.5 Tf {sx:.2f} {sy:.2f} Td (NIP. {_pdf_escape(signer.get('nip', '-'))}) Tj ET")

    y = min(y - 95, sy - 24)

    # Tembusan & Catatan
    tembusan = doc.get("tembusan", [])
    catatan = doc.get("catatan_list", [])
    if tembusan or catatan:
        ensure_space(65)
        y_left = y
        y_right = y
        if tembusan:
            cmds.append(f"BT /F2 8 Tf {margin_l:.2f} {y_left:.2f} Td (Tembusan:) Tj ET")
            y_left -= 10
            for idx_t, t in enumerate(tembusan, 1):
                cmds.append(f"BT /F1 7.5 Tf {margin_l+6:.2f} {y_left:.2f} Td ({idx_t}. {_pdf_escape(t)}) Tj ET")
                y_left -= 9.5
        if catatan:
            cmds.append(f"BT /F2 8 Tf 315 {y_right:.2f} Td (Catatan:) Tj ET")
            y_right -= 10
            for c_item in catatan:
                for cl in _wrap_text(f"- {c_item}", 42):
                    cmds.append(f"BT /F1 7.5 Tf 321 {y_right:.2f} Td ({_pdf_escape(cl)}) Tj ET")
                    y_right -= 9.5
        y = min(y_left, y_right) - 8

    # Optional post-body attachment table if {{key}} was not placed inline in body_paragraphs
    if table_data and table_data.get("rows") and not placed_inline_table:
        draw_attachment_table_block(table_data, with_heading=True)

    # Assemble PDF 1.4 Objects
    objs: List[bytes] = []

    def add_obj(body: bytes) -> int:
        objs.append(body)
        return len(objs)

    f1_id = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    f2_id = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
    f3_id = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>")
    pages_id = add_obj(b"")  # placeholder

    page_ids: List[int] = []
    for p_cmds in pages_cmds:
        stream_raw = "\n".join(p_cmds).encode("latin-1", "replace")
        comp = zlib.compress(stream_raw)
        c_id = add_obj(f"<< /Length {len(comp)} /Filter /FlateDecode >>\nstream\n".encode("ascii") + comp + b"\nendstream")
        p_body = (
            f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 {W:.2f} {H:.2f}] "
            f"/Resources << /Font << /F1 {f1_id} 0 R /F2 {f2_id} 0 R /F3 {f3_id} 0 R >> >> "
            f"/Contents {c_id} 0 R >>"
        ).encode("ascii")
        page_ids.append(add_obj(p_body))

    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objs[pages_id - 1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode("ascii")
    cat_id = add_obj(f"<< /Type /Catalog /Pages {pages_id} 0 R >>".encode("ascii"))

    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for idx, body in enumerate(objs, 1):
        offsets.append(len(out))
        out.extend(f"{idx} 0 obj\n".encode("ascii"))
        out.extend(body)
        out.extend(b"\nendobj\n")

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(f"trailer\n<< /Size {len(objs) + 1} /Root {cat_id} 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))
    return bytes(out)
