"""Local HTTP Server & Backend Engine for Persuratan Digital FITK.

Simulates Google Apps Script Web App + Google Sheets DB + Google Drive Folder Besar
using Python 3 standard library + SQLite so all workflows can be previewed and
verified locally before deploying to Google Workspace.
"""

from __future__ import annotations

import base64
import datetime
import hashlib
import json
import mimetypes
import os
import re
import secrets
import shutil
import sqlite3
import threading
import time
import urllib.parse
import zipfile
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple

from db_init import (
    BASE_DIR,
    DB_PATH,
    DRIVE_ROOT,
    FOLDER_BESAR_DEFAULT,
    ensure_runtime_defaults,
    hash_password,
    make_qr_sig,
    safe_fs_name,
    seed_all,
    win_safe_path,
)
from qr_pdf import generate_letter_pdf_bytes, render_qr_svg

FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
DIST_DIR = os.path.join(FRONTEND_DIR, "dist")
PUBLIC_IMG_DIR = os.path.join(FRONTEND_DIR, "public", "images")
NUMBERING_LOCK = threading.Lock()
DEFAULT_PORT = 8765

ROMAN_MONTHS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]
INDO_MONTHS = [
    "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA cache_size=-20000")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def get_setting(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM app_settings WHERE key=?", (key,)).fetchone()
    if row and row["value"] is not None:
        return str(row["value"])
    return default


def set_setting(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute(
        """INSERT INTO app_settings (key, value, updated_at) VALUES (?,?,?)
           ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at""",
        (key, str(value), now_str()),
    )


def get_portal_base_url(conn: sqlite3.Connection, fallback: str = "https://surat-mahasiswa-fitk.pages.dev") -> str:
    val = get_setting(conn, "portal_base_url", fallback).strip().rstrip("/")
    return val or fallback


def is_dev_key_valid(conn: sqlite3.Connection, candidate: str = "") -> bool:
    cand = str(candidate or "").strip()
    if not cand:
        return False
    real_key = (get_setting(conn, "maintenance_dev_key", "fitk-dev-2026") or "fitk-dev-2026").strip()
    return bool(real_key and secrets.compare_digest(cand, real_key))


def get_public_site_settings(conn: sqlite3.Connection, dev_candidate: str = "") -> Dict[str, Any]:
    b_enabled = str(get_setting(conn, "banner_enabled", "1")).strip()
    m_mode = str(get_setting(conn, "maintenance_mode", "0")).strip()
    return {
        "portal_base_url": get_portal_base_url(conn),
        "banner_enabled": "0" if b_enabled == "0" else "1",
        "banner_image_url": str(get_setting(conn, "banner_image_url", "") or ""),
        "banner_title": str(get_setting(conn, "banner_title", "Layanan Surat Mahasiswa FITK") or "Layanan Surat Mahasiswa FITK"),
        "banner_subtitle": str(get_setting(conn, "banner_subtitle", "UIN Syarif Hidayatullah Jakarta") or "UIN Syarif Hidayatullah Jakarta"),
        "maintenance_mode": "1" if m_mode == "1" else "0",
        "maintenance_message": str(
            get_setting(
                conn,
                "maintenance_message",
                "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi.",
            )
            or "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi."
        ),
        "footer_copyright": str(
            get_setting(conn, "footer_copyright", "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist")
            or "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist"
        ),
        "dev_access_valid": is_dev_key_valid(conn, dev_candidate),
    }


def build_masters_public(conn: sqlite3.Connection) -> Dict[str, Any]:
    prodi = [dict(r) for r in conn.execute("SELECT * FROM master_prodi WHERE status='Aktif' ORDER BY jenjang, nama_prodi")]
    kaprodi = [dict(r) for r in conn.execute("SELECT * FROM master_kaprodi WHERE status='Aktif' ORDER BY nama_kaprodi")]
    dosen = [dict(r) for r in conn.execute("SELECT * FROM master_dosen ORDER BY nama_pegawai")]
    pejabat = [dict(r) for r in conn.execute("SELECT * FROM master_pejabat ORDER BY id")]
    cm_rows = conn.execute("SELECT * FROM custom_masters ORDER BY id").fetchall()
    custom_masters = {}
    for cm in cm_rows:
        items = [
            {"id": it["id"], **json.loads(it["data_json"])}
            for it in conn.execute("SELECT * FROM custom_master_items WHERE master_id=? AND is_active=1 ORDER BY sort_order, id", (cm["id"],))
        ]
        custom_masters[cm["master_code"]] = {
            "id": cm["id"],
            "code": cm["master_code"],
            "name": cm["master_name"],
            "description": cm["description"],
            "columns": json.loads(cm["columns_json"]),
            "is_system": bool(cm["is_system"]),
            "items": items,
        }
    reg_users_cnt = conn.execute("SELECT COUNT(*) FROM users WHERE role_code='USER'").fetchone()[0]
    return {
        "prodi": prodi,
        "kaprodi": kaprodi,
        "dosen": dosen,
        "pejabat": pejabat,
        "custom_masters": custom_masters,
        "registered_users_count": reg_users_cnt,
    }


def build_active_letters(conn: sqlite3.Connection) -> List[Dict[str, Any]]:
    letters = [dict(r) for r in conn.execute("SELECT * FROM letter_types WHERE status='Aktif' ORDER BY id")]
    if not letters:
        return letters
    all_fields = [dict(f) for f in conn.execute("SELECT * FROM form_fields WHERE status='Aktif' ORDER BY order_no")]
    all_cols = [dict(c) for c in conn.execute("SELECT * FROM form_table_columns ORDER BY order_no")]
    cols_by_fid: Dict[int, List[Dict[str, Any]]] = {}
    for c in all_cols:
        cols_by_fid.setdefault(c["field_id"], []).append(c)
    fields_by_lid: Dict[int, List[Dict[str, Any]]] = {}
    for fl in all_fields:
        fl["columns"] = cols_by_fid.get(fl["id"], []) if fl["category"] == "COLUMN_GROUP" else []
        fields_by_lid.setdefault(fl["letter_id"], []).append(fl)
    for lt in letters:
        lt["fields"] = fields_by_lid.get(lt["id"], [])
    return letters


WIB_TZ = datetime.timezone(datetime.timedelta(hours=7))


def now_str() -> str:
    return datetime.datetime.now(WIB_TZ).strftime("%Y-%m-%d %H:%M:%S")


def format_indo_date(date_str: Optional[str] = None) -> Tuple[str, str, str, str]:
    """Return (tanggal_lengkap, bulan_romawi, bulan_2digit, tahun)."""
    if date_str:
        try:
            dt = datetime.datetime.strptime(date_str[:10], "%Y-%m-%d")
        except Exception:
            dt = datetime.datetime.now(WIB_TZ)
    else:
        dt = datetime.datetime.now(WIB_TZ)
    m = dt.month
    return f"{dt.day} {INDO_MONTHS[m]} {dt.year}", ROMAN_MONTHS[m], f"{m:02d}", str(dt.year)


ACRONYM_WORDS = {
    "FITK", "UIN", "PGMI", "PIAUD", "PAUD", "PBA", "PBI", "PBSI", "PMTK", "PBIO", "PKIM", "PFIS",
    "MPI", "PAI", "TBIN", "TMTK", "IPS", "IPA", "PPKN", "BK", "SD", "SMP", "SMA", "SMK", "MA",
    "MTS", "MI", "RA", "TK", "S1", "S2", "S3", "D3", "D4", "SK", "SKL", "KRS", "KHS", "KTM",
    "KTP", "KK", "SIM", "STNK", "NIM", "NIP", "NIDN", "IPK", "TU", "LPDP", "BAZNAS", "BUMN",
    "PNS", "ASN", "PPPK", "BPJS", "NPWP", "RI", "DKI", "DIY", "NTB", "NTT", "JKT", "PP", "UU",
    "PT", "CV", "RS", "RSUD", "BRI", "BNI", "BSI", "BTN", "BEM", "DEMA", "SEMA", "HMPS", "UKM",
    "KKN", "PLP", "PPL", "PPG", "PKL", "TOEFL", "IELTS", "TOAFL", "PKH", "KIP", "RUU", "SOP",
    "SKPI", "LSM", "BKKBN", "PEMDA", "II", "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII",
    "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX",
}


def apply_text_case(val: str, mode: str) -> str:
    s = str(val or "").strip()
    if mode == "UPPER":
        return s.upper()
    if mode == "LOWER":
        return s.lower()
    if mode == "TITLE":
        has_lower = any(ch.islower() for ch in s)

        def fmt_token(tok: str) -> str:
            if not tok:
                return ""
            m_wrap = re.match(r"^([^A-Za-z0-9]*)([A-Za-z0-9]+)([^A-Za-z0-9]*)$", tok)
            if not m_wrap:
                return tok[:1].upper() + tok[1:].lower()
            lead, core, trail = m_wrap.group(1), m_wrap.group(2), m_wrap.group(3)
            up_core = core.upper()
            if up_core in ACRONYM_WORDS:
                return f"{lead}{up_core}{trail}"
            if has_lower and 2 <= len(core) <= 6 and core.isupper():
                return f"{lead}{up_core}{trail}"
            if lead == "(" and trail == ")" and 2 <= len(core) <= 6 and core.isupper():
                return f"{lead}{up_core}{trail}"
            return f"{lead}{core[:1].upper()}{core[1:].lower()}{trail}"

        return " ".join(fmt_token(w) for w in s.split(" "))
    return s


def format_nomor_urut(urut: int, digits: int = 0) -> str:
    d = int(digits or 0)
    return str(urut).zfill(d) if d > 1 else str(urut)


def log_audit(conn: sqlite3.Connection, actor_email: str, actor_role: str, action: str, target: str = "", detail: str = "") -> None:
    conn.execute(
        "INSERT INTO audit_logs (actor_email, actor_role, action, target, detail, created_at) VALUES (?,?,?,?,?,?)",
        (actor_email, actor_role, action, target, detail, now_str()),
    )


def send_local_email(conn: sqlite3.Connection, recipient: str, subject: str, body: str, trigger_type: str, nomor_ajuan: str = "") -> None:
    conn.execute(
        "INSERT INTO email_outbox (recipient_email, subject, body_text, trigger_type, related_nomor_ajuan, status, sent_at) VALUES (?,?,?,?,?,?,?)",
        (recipient, subject, body, trigger_type, nomor_ajuan, "SENT_LOCAL", now_str()),
    )


def format_date_field_indo(val_str: str) -> str:
    s = str(val_str or "").strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return format_indo_date(s)[0]
    return s


def render_email_vars(template: str, vars_map: Dict[str, str]) -> str:
    res = str(template or "")
    for k, v in vars_map.items():
        res = res.replace(f"{{{{{k}}}}}", str(v or ""))
    return res


def extract_docx_placeholders(raw_bytes: bytes) -> Tuple[List[str], str]:
    """Read uploaded .docx binary and extract {{placeholders}} and plain paragraphs."""
    placeholders: List[str] = []
    paras: List[str] = []
    try:
        import io
        with zipfile.ZipFile(io.BytesIO(raw_bytes), "r") as z:
            if "word/document.xml" in z.namelist():
                xml_data = z.read("word/document.xml")
                tree = ET.fromstring(xml_data)
                W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
                for p in tree.findall(f".//{W}p"):
                    txt = "".join(t.text or "" for t in p.iter(f"{W}t"))
                    if txt.strip():
                        paras.append(txt.strip())
                blob = "\n".join(paras)
                placeholders = sorted(set(re.findall(r"\{\{([^}]+)\}\}", blob)))
    except Exception:
        pass
    return placeholders, "\n".join(paras[:30])


def validate_and_normalize_submission(
    conn: sqlite3.Connection,
    letter: sqlite3.Row,
    fields: List[sqlite3.Row],
    raw_payload: Dict[str, Any],
    raw_table_rows: Dict[str, List[Dict[str, Any]]],
    raw_files: Dict[str, Any],
    existing_files: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[Optional[str], Dict[str, Any], Dict[str, List[Dict[str, Any]]], List[Dict[str, Any]]]:
    """Validate payload, text cases, digit rules, options, table groups, and upload files."""
    clean_payload: Dict[str, Any] = {}
    clean_tables: Dict[str, List[Dict[str, Any]]] = {}
    staged_files: List[Dict[str, Any]] = list(existing_files or [])
    existing_by_key = {f.get("field_key"): f for f in staged_files}

    for f in fields:
        if f["status"] != "Aktif":
            continue
        key = f["placeholder_key"]
        label = f["label"]
        cat = f["category"]
        req = bool(f["is_required"])

        if cat == "UPLOAD":
            f_obj = raw_files.get(key)
            if f_obj and isinstance(f_obj, dict) and f_obj.get("base64"):
                fname = str(f_obj.get("name", "upload.bin"))
                ext = fname.rsplit(".", 1)[-1].lower() if "." in fname else ""
                allowed = [x.strip().lower().lstrip(".") for x in str(f["allowed_extensions"] or "").split(",") if x.strip()]
                if allowed and ext not in allowed:
                    return f"Ekstensi file '{label}' harus salah satu dari: {', '.join(allowed).upper()}", {}, {}, []
                try:
                    b64_part = f_obj["base64"].split(",")[-1]
                    file_bytes = base64.b64decode(b64_part)
                except Exception:
                    return f"File '{label}' tidak valid.", {}, {}, []
                max_mb = float(f["max_file_size_mb"] or 2.0)
                if len(file_bytes) > max_mb * 1024 * 1024:
                    return f"Ukuran file '{label}' melebihi batas maksimal {max_mb:g} MB.", {}, {}, []
                staged_files = [sf for sf in staged_files if sf.get("field_key") != key]
                staged_files.append({
                    "field_key": key,
                    "label": label,
                    "original_name": fname,
                    "ext": ext,
                    "prefix": f["file_prefix"] or "DOC",
                    "size_bytes": len(file_bytes),
                    "_bytes": file_bytes,
                })
            elif key in existing_by_key:
                pass  # keep previously uploaded file during revision
            elif req:
                return f"Berkas '{label}' wajib diunggah.", {}, {}, []
            continue

        if cat == "COLUMN_GROUP":
            rows = raw_table_rows.get(key, [])
            if req and (not isinstance(rows, list) or len(rows) == 0):
                return f"'{label}' minimal harus memiliki 1 baris data.", {}, {}, []
            cols = conn.execute(
                "SELECT * FROM form_table_columns WHERE field_id=? ORDER BY order_no ASC", (f["id"],)
            ).fetchall()
            cleaned_rows: List[Dict[str, Any]] = []
            for r_idx, row in enumerate(rows, 1):
                c_row: Dict[str, Any] = {}
                for col in cols:
                    ch = col["col_header"]
                    raw_cv = row.get(ch, "")
                    if isinstance(raw_cv, list):
                        c_items = [str(x).strip() for x in raw_cv if str(x).strip()]
                        if "__OTHER__" in c_items:
                            oth_c = str(row.get(f"{ch}__other", "")).strip()
                            c_items = [oth_c if x == "__OTHER__" else x for x in c_items] if oth_c else [x for x in c_items if x != "__OTHER__"]
                        v = ", ".join(c_items)
                    else:
                        v = str(raw_cv or "").strip()
                        if v == "__OTHER__":
                            v = str(row.get(f"{ch}__other", "")).strip()
                    if col["is_required"] and not v:
                        return f"Baris {r_idx} pada '{label}': kolom '{ch}' wajib diisi.", {}, {}, []
                    if v:
                        cfmt = (col["input_format"] if "input_format" in col.keys() else None) or "PLAIN"
                        if col["is_number_only"] and cfmt != "DECIMAL" and not re.fullmatch(r"\d+", v):
                            return f"Baris {r_idx} pada '{label}': '{ch}' hanya boleh berisi angka.", {}, {}, []
                        if cfmt == "DECIMAL":
                            if not re.fullmatch(r"\d+([.,]\d+)?", v):
                                return f"Baris {r_idx} pada '{label}': '{ch}' harus berupa angka/desimal valid (mis. 3,85 atau 3.85).", {}, {}, []
                        len_chk = len(v.replace(",", "").replace(".", "")) if cfmt == "DECIMAL" else len(v)
                        if col["min_digit"] and len_chk < int(col["min_digit"]):
                            return f"Baris {r_idx} pada '{label}': '{ch}' minimal {col['min_digit']} karakter/digit.", {}, {}, []
                        if col["max_digit"] and len_chk > int(col["max_digit"]):
                            return f"Baris {r_idx} pada '{label}': '{ch}' maksimal {col['max_digit']} karakter/digit.", {}, {}, []
                        if cfmt == "EMAIL" and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", v):
                            return f"Baris {r_idx} pada '{label}': format email pada '{ch}' tidak valid.", {}, {}, []
                        if cfmt == "TIME":
                            m_t = re.fullmatch(r"([01]?\d|2[0-3]):([0-5]\d)", v)
                            if not m_t:
                                return f"Baris {r_idx} pada '{label}': '{ch}' harus format waktu HH:MM.", {}, {}, []
                            v = f"{int(m_t.group(1)):02d}:{m_t.group(2)}"
                        if cfmt == "DATE" or re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
                            v = format_date_field_indo(v)
                        elif cfmt not in ("DECIMAL", "TIME"):
                            v = apply_text_case(v, col["text_case"])
                    c_row[ch] = v
                cleaned_rows.append(c_row)
            clean_tables[key] = cleaned_rows
            continue

        # Category: TEXT
        raw_val = raw_payload.get(key, "")
        if isinstance(raw_val, list):
            # Multiple choice checkboxes
            items = [str(x).strip() for x in raw_val if str(x).strip()]
            if "__OTHER__" in items:
                other_txt = str(raw_payload.get(f"{key}__other", "")).strip()
                if other_txt:
                    items = [other_txt if x == "__OTHER__" else x for x in items]
                else:
                    items = [x for x in items if x != "__OTHER__"]
            val_str = ", ".join(items)
        else:
            val_str = str(raw_val or "").strip()
            if val_str == "__OTHER__":
                val_str = str(raw_payload.get(f"{key}__other", "")).strip()

        if req and not val_str:
            return f"Field '{label}' wajib diisi.", {}, {}, []

        if val_str:
            fmt = f["input_format"] or "PLAIN"
            if f["is_number_only"] and fmt != "DECIMAL" and not re.fullmatch(r"\d+", val_str):
                return f"Field '{label}' hanya boleh berisi angka.", {}, {}, []
            if fmt == "DECIMAL":
                if not re.fullmatch(r"\d+([.,]\d+)?", val_str):
                    return f"Field '{label}' harus berupa angka desimal valid (mis. 3,85 atau 3.85).", {}, {}, []
            len_chk = len(val_str.replace(",", "").replace(".", "")) if fmt == "DECIMAL" else len(val_str)
            if f["min_digit"] and len_chk < int(f["min_digit"]):
                return f"Field '{label}' minimal {f['min_digit']} karakter/digit.", {}, {}, []
            if f["max_digit"] and len_chk > int(f["max_digit"]):
                return f"Field '{label}' maksimal {f['max_digit']} karakter/digit.", {}, {}, []
            if fmt == "EMAIL" and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", val_str):
                return f"Format email pada '{label}' tidak valid.", {}, {}, []
            if fmt == "TIME":
                m_t = re.fullmatch(r"([01]?\d|2[0-3]):([0-5]\d)", val_str)
                if not m_t:
                    return f"Field '{label}' harus format waktu HH:MM.", {}, {}, []
                val_str = f"{int(m_t.group(1)):02d}:{m_t.group(2)}"
            if fmt == "DATE" or re.fullmatch(r"\d{4}-\d{2}-\d{2}", val_str):
                val_str = format_date_field_indo(val_str)
            elif fmt not in ("DECIMAL", "TIME"):
                val_str = apply_text_case(val_str, f["text_case"])

        clean_payload[key] = val_str

    return None, clean_payload, clean_tables, staged_files


def resolve_prodi_and_kaprodi(conn: sqlite3.Connection, payload: Dict[str, Any], fallback_prodi_id: Optional[int] = None) -> Tuple[Optional[int], str, str, Dict[str, str]]:
    """Match selected Program Studi & Jenjang to Master Prodi + Master Kaprodi."""
    prodi_val = str(payload.get("Program Studi", "")).strip()
    jenjang_val = str(payload.get("Jenjang", "")).strip()
    prodi_row = None
    if prodi_val:
        prodi_row = conn.execute(
            "SELECT * FROM master_prodi WHERE UPPER(nama_lengkap_upper)=UPPER(?) OR UPPER(nama_prodi)=UPPER(?) LIMIT 1",
            (prodi_val, prodi_val),
        ).fetchone()
    if not prodi_row and fallback_prodi_id:
        prodi_row = conn.execute("SELECT * FROM master_prodi WHERE id=?", (fallback_prodi_id,)).fetchone()

    kap_info = {"nama_kaprodi": "Ketua Program Studi", "nip_kaprodi": "-", "tugas_tambahan": ""}
    if prodi_row:
        if prodi_row["kaprodi_id"]:
            krow = conn.execute("SELECT * FROM master_kaprodi WHERE id=?", (prodi_row["kaprodi_id"],)).fetchone()
            if krow:
                kap_info = {
                    "nama_kaprodi": krow["nama_kaprodi"],
                    "nip_kaprodi": krow["nip_nrp"],
                    "tugas_tambahan": krow["tugas_tambahan"],
                }
        return prodi_row["id"], prodi_val or prodi_row["nama_lengkap_upper"], jenjang_val or prodi_row["jenjang"], kap_info
    return fallback_prodi_id, prodi_val, jenjang_val, kap_info


def finalize_and_publish_letter(
    conn: sqlite3.Connection,
    sub_id: int,
    letter: sqlite3.Row,
    base_url: str,
    verified_by_email: str,
) -> Dict[str, Any]:
    """Lock global Nomor Induk Surat, build Drive subfolder, move uploads, generate PDF, and send email."""
    sub = conn.execute("SELECT * FROM submissions WHERE id=?", (sub_id,)).fetchone()
    payload = json.loads(sub["payload_json"])
    tables_map = json.loads(sub["table_rows_json"]) if sub["table_rows_json"] else {}
    if isinstance(tables_map, list):
        # backward compat for seeded SIP-Kelompok
        table_rows = tables_map
        tables_dict = {"Tabel Anggota": table_rows} if table_rows else {}
    else:
        tables_dict = tables_map

    files_list = json.loads(sub["files_json"]) if sub["files_json"] else []

    tgl_surat, bulan_romawi, bulan_2, tahun = format_indo_date()

    with NUMBERING_LOCK:
        # Reuse existing nomor_induk if regenerating, else increment explicit yearly counter
        if sub["nomor_induk"]:
            next_urut = int(sub["nomor_induk"])
        else:
            raw_last = get_setting(conn, "nomor_induk_last", "")
            if raw_last != "":
                cur_last = int(raw_last)
            else:
                row_max = conn.execute("SELECT COALESCE(MAX(nomor_urut), 227) FROM nomor_induk_surat").fetchone()
                cur_last = int(row_max[0])
            next_urut = cur_last + 1
            set_setting(conn, "nomor_induk_last", str(next_urut))

        digits_cfg = int(get_setting(conn, "nomor_surat_digits", "0") or 0)
        nomor_urut_fmt = format_nomor_urut(next_urut, digits_cfg)
        nomor_surat_resmi = (
            str(letter["nomor_surat_pattern"] or "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}")
            .replace("{{NOMOR}}", nomor_urut_fmt)
            .replace("{{BULAN_ROMAWI}}", bulan_romawi)
            .replace("{{BULAN_ANGKA}}", bulan_2)
            .replace("{{TAHUN}}", tahun)
        )

        # Build Subfolder under Folder Besar
        folder_besar = safe_fs_name(letter["folder_besar"] or FOLDER_BESAR_DEFAULT, 28)
        sub_pat = str(letter["subfolder_pattern"] or "{{NOMOR_AJUAN}} - {{NAMA}}")
        sub_folder_raw = (
            sub_pat.replace("{{NOMOR_AJUAN}}", sub["nomor_ajuan"])
            .replace("{{NAMA}}", safe_fs_name(sub["nama_pemohon"], 24))
            .replace("{{KODE}}", letter["kode"])
        )
        sub_folder_name = safe_fs_name(sub_folder_raw, 48)
        sub_rel = f"{folder_besar}/{safe_fs_name(letter['kode'], 16)}/{sub_folder_name}"
        sub_abs = os.path.join(DRIVE_ROOT, *sub_rel.split("/"))
        os.makedirs(win_safe_path(sub_abs), exist_ok=True)

        # Move staging upload files into the letter's final Subfolder
        updated_files: List[Dict[str, Any]] = []
        for fitem in files_list:
            old_rel = fitem.get("rel_path", "")
            fname = os.path.basename(old_rel) if old_rel else fitem.get("saved_name", "dokumen.bin")
            new_rel = f"{sub_rel}/{fname}"
            old_abs = os.path.join(DRIVE_ROOT, *old_rel.split("/")) if old_rel else ""
            new_abs = os.path.join(DRIVE_ROOT, *new_rel.split("/"))
            if old_abs and os.path.exists(win_safe_path(old_abs)) and old_abs != new_abs:
                shutil.move(win_safe_path(old_abs), win_safe_path(new_abs))
            fitem["rel_path"] = new_rel
            fitem["drive_url"] = f"/drive/{urllib.parse.quote(new_rel)}"
            updated_files.append(fitem)

        # Clean up empty staging dir if exists
        staging_dir = os.path.join(DRIVE_ROOT, "_STAGING", safe_fs_name(sub["nomor_ajuan"], 40))
        if os.path.isdir(staging_dir) and not os.listdir(staging_dir):
            try:
                os.rmdir(staging_dir)
            except Exception:
                pass

        # Resolve Signer
        _, _, _, kap_info = resolve_prodi_and_kaprodi(conn, payload, sub["prodi_id"])
        if letter["pejabat_kode"] == "KAPRODI":
            signer_dict = {
                "a_n": "a.n. Dekan",
                "jabatan": f"Ketua Program Studi {sub['prodi_nama']}",
                "nama": kap_info["nama_kaprodi"],
                "nip": kap_info["nip_kaprodi"],
                "signature_mode": letter["signature_mode"],
            }
        else:
            pej = conn.execute("SELECT * FROM master_pejabat WHERE kode=?", (letter["pejabat_kode"],)).fetchone()
            signer_dict = {
                "a_n": pej["a_n"] if pej else "a.n. Dekan",
                "jabatan": pej["jabatan"] if pej else "Pejabat FITK",
                "nama": pej["nama_pejabat"] if pej else "Pimpinan FITK",
                "nip": pej["nip"] if pej else "-",
                "signature_mode": letter["signature_mode"],
            }

        # Render Template Content
        tpl_cfg = json.loads(letter["template_body_json"] or "{}")
        portal_url = get_portal_base_url(conn, base_url)
        view_url = f"{portal_url}/?page=surat&no={urllib.parse.quote(sub['nomor_ajuan'])}&sig={sub['qr_sig']}"

        # Helper to format dates in Indonesian inside text (DD MMMM YYYY for all YYYY-MM-DD values)
        enriched = dict(payload)
        for ek, ev in list(enriched.items()):
            if isinstance(ev, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", ev.strip()):
                enriched[ek] = format_date_field_indo(ev.strip())
        enriched["Nomor Surat"] = nomor_surat_resmi
        enriched["Nomor Ajuan"] = sub["nomor_ajuan"]
        enriched["Tanggal Surat"] = tgl_surat
        enriched["Bulan"] = bulan_romawi
        enriched["Tahun"] = tahun
        enriched["Nama Kaprodi"] = kap_info["nama_kaprodi"]
        enriched["NIP Kaprodi"] = kap_info["nip_kaprodi"]
        enriched["Link View Surat"] = view_url
        enriched["TTL"] = f"{enriched.get('Tempat Lahir', '-')}, {enriched.get('Tanggal Lahir', '-')}"
        enriched["JENJANG_PRODI"] = f"{enriched.get('Jenjang', '')} - {enriched.get('Program Studi', '')}".strip(" -")
        enriched["ALAMAT_LENGKAP"] = ", ".join(
            x for x in [
                enriched.get("Alamat", ""),
                f"RT {enriched.get('RT', '')}/RW {enriched.get('RW', '')}" if (enriched.get("RT") or enriched.get("RW")) else "",
                enriched.get("Desa/Kelurahan", ""),
                enriched.get("Kecamatan", ""),
                enriched.get("Kabupaten/Kota", ""),
                enriched.get("Provinsi", ""),
                enriched.get("Kode Pos", ""),
            ] if x
        )

        def sub_vars(text: str, preserve_table_keys: bool = False) -> str:
            res = str(text or "")
            for pk, pv in enriched.items():
                res = res.replace(f"{{{{{pk}}}}}", str(pv))
            if preserve_table_keys and tables_dict:
                def _repl_unmapped(m: re.Match) -> str:
                    tag = m.group(1).strip()
                    if any(tag.lower() == str(tk).lower() for tk in tables_dict.keys()):
                        return m.group(0)
                    return "-"
                res = re.sub(r"\{\{([^}]+)\}\}", _repl_unmapped, res)
            else:
                res = re.sub(r"\{\{[^}]+\}\}", "-", res)
            return res

        # Build KV rows
        kv_rows: List[Tuple[str, str]] = []
        if tpl_cfg.get("kv_keys"):
            for lbl, key in tpl_cfg["kv_keys"]:
                kv_rows.append((sub_vars(lbl), str(enriched.get(key, sub_vars(f"{{{{{key}}}}}")))))
        else:
            # Auto-generate KV rows for newly created custom letters from Superadmin
            for k, v in payload.items():
                if k not in ("Email Aktif",) and not str(k).endswith("__other"):
                    kv_rows.append((k, str(enriched.get(k, v))))

        intro_paras = [sub_vars(p) for p in tpl_cfg.get("intro", [
            "Dekan Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta menerangkan bahwa:"
        ])]
        body_paras = [sub_vars(p, preserve_table_keys=True) for p in tpl_cfg.get("body", [
            "adalah benar mahasiswa/civitas Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta.",
            "Demikian surat ini dibuat agar dapat dipergunakan sebagaimana mestinya."
        ])]

        table_data = None
        if tables_dict:
            first_key = next(iter(tables_dict))
            trows = tables_dict[first_key]
            if trows:
                headers = ["No"] + list(trows[0].keys())
                rows_fmt = []
                for idx_r, tr in enumerate(trows, 1):
                    rows_fmt.append([str(idx_r)] + [str(tr.get(h, "")) for h in headers[1:]])
                table_data = {
                    "key": first_key,
                    "title": f"Lampiran: {first_key}",
                    "headers": headers,
                    "rows": rows_fmt,
                }

        pdf_filename = f"{safe_fs_name(letter['kode'], 14)} - {safe_fs_name(sub['nama_pemohon'], 24)} - {safe_fs_name(sub['nomor_ajuan'], 28)}.pdf"
        pdf_rel = f"{sub_rel}/{pdf_filename}"
        pdf_abs = os.path.join(DRIVE_ROOT, *pdf_rel.split("/"))

        pdf_bytes = generate_letter_pdf_bytes({
            "title": sub_vars(tpl_cfg.get("title", letter["nama_surat"].upper())),
            "nomor_surat": nomor_surat_resmi,
            "nomor_ajuan": sub["nomor_ajuan"],
            "tanggal_surat": tgl_surat,
            "theme_color_hex": letter["theme_color_hex"],
            "accent_style": letter["accent_style"],
            "layout_type": letter["layout_type"],
            "hal": sub_vars(tpl_cfg.get("hal_tpl", letter["nama_surat"])),
            "lampiran": str(enriched.get("Lampiran", "1 Lembar")),
            "intro_paragraphs": intro_paras,
            "kv_rows": kv_rows,
            "body_paragraphs": body_paras,
            "signer": signer_dict,
            "tembusan": tpl_cfg.get("tembusan", ["Dekan FITK;"]),
            "catatan_list": tpl_cfg.get("catatan", []),
            "qr_url": view_url,
            "table_data": table_data,
        })
        with open(win_safe_path(pdf_abs), "wb") as pf:
            pf.write(pdf_bytes)

        # Update Nomor Induk & Submissions
        judul_surat = f"{letter['nama_surat']} - {sub['nama_pemohon']}"
        existing_induk = conn.execute("SELECT id FROM nomor_induk_surat WHERE nomor_ajuan=?", (sub["nomor_ajuan"],)).fetchone()
        if existing_induk:
            conn.execute(
                "UPDATE nomor_induk_surat SET nomor_urut=?, nomor_surat_resmi=?, status='Surat Terbit', view_url=?, pdf_rel_path=?, subfolder_rel_path=? WHERE id=?",
                (next_urut, nomor_surat_resmi, view_url, pdf_rel, sub_rel, existing_induk["id"]),
            )
        else:
            conn.execute(
                """INSERT INTO nomor_induk_surat (
                    nomor_urut, nomor_surat_resmi, nomor_ajuan, letter_code, jenis_surat,
                    nama_pemohon, judul_surat, issued_at, status, view_url, pdf_rel_path, subfolder_rel_path
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                (next_urut, nomor_surat_resmi, sub["nomor_ajuan"], letter["kode"], letter["nama_surat"],
                 sub["nama_pemohon"], judul_surat, now_str(), "Surat Terbit", view_url, pdf_rel, sub_rel),
            )

        conn.execute(
            """UPDATE submissions SET
                status_verifikasi='Diterima', status_surat='Surat Terbit',
                verified_by=?, verified_at=?, nomor_induk=?, nomor_surat_resmi=?,
                tanggal_surat=?, bulan=?, tahun=?, subfolder_rel_path=?, pdf_rel_path=?,
                files_json=?, updated_at=?
               WHERE id=?""",
            (
                verified_by_email, now_str(), next_urut, nomor_surat_resmi,
                tgl_surat, bulan_romawi, tahun, sub_rel, pdf_rel,
                json.dumps(updated_files, ensure_ascii=False), now_str(), sub_id,
            ),
        )

    # Send Approval Email into local Outbox (always ensure View Surat & PDF links are included)
    pdf_full_url = f"{base_url}/drive/{urllib.parse.quote(pdf_rel)}"
    email_vars = {
        "Nama Lengkap": sub["nama_pemohon"],
        "NIM Mahasiswa": sub["nim_pemohon"],
        "Nomor Ajuan": sub["nomor_ajuan"],
        "Nomor Surat": nomor_surat_resmi,
        "Link PDF": pdf_full_url,
        "Link View Surat": view_url,
        "Catatan": sub["catatan"] or "-",
    }
    subj = render_email_vars(letter["email_subject_approved"] or f"[Terbit] {letter['nama_surat']} - {{{{Nomor Ajuan}}}}", email_vars)
    body = render_email_vars(
        letter["email_body_approved"]
        or f"Yth. {sub['nama_pemohon']},\n\nSurat Anda telah terbit.\nNomor Surat: {nomor_surat_resmi}\nLink PDF: {pdf_full_url}\nView Surat (Verifikasi): {view_url}",
        email_vars,
    )
    if view_url not in body:
        body += f"\n\nLink View Surat (Verifikasi): {view_url}"
    if pdf_full_url not in body:
        body += f"\nLink Unduh PDF Resmi: {pdf_full_url}"
    send_local_email(conn, sub["email_pemohon"], subj, body, "Diterima", sub["nomor_ajuan"])

    return {
        "nomor_ajuan": sub["nomor_ajuan"],
        "nomor_induk": next_urut,
        "nomor_surat_resmi": nomor_surat_resmi,
        "subfolder_rel_path": sub_rel,
        "pdf_url": f"/drive/{urllib.parse.quote(pdf_rel)}",
        "view_url": f"/?page=surat&no={urllib.parse.quote(sub['nomor_ajuan'])}&sig={sub['qr_sig']}",
    }


def build_view_surat_data(conn: sqlite3.Connection, nomor_ajuan: str, sig: str, base_url: str) -> Optional[Dict[str, Any]]:
    sub = conn.execute("SELECT * FROM submissions WHERE nomor_ajuan=?", (nomor_ajuan,)).fetchone()
    if not sub:
        return None
    letter = conn.execute("SELECT * FROM letter_types WHERE id=?", (sub["letter_id"],)).fetchone()
    payload = json.loads(sub["payload_json"])
    tables_raw = json.loads(sub["table_rows_json"]) if sub["table_rows_json"] else {}
    if isinstance(tables_raw, list):
        tables_dict = {"Daftar Anggota Kelompok": tables_raw} if tables_raw else {}
    else:
        tables_dict = tables_raw

    _, _, _, kap_info = resolve_prodi_and_kaprodi(conn, payload, sub["prodi_id"])
    if letter["pejabat_kode"] == "KAPRODI":
        signer = {
            "a_n": "a.n. Dekan",
            "jabatan": f"Ketua Program Studi {sub['prodi_nama']}",
            "nama": kap_info["nama_kaprodi"],
            "nip": kap_info["nip_kaprodi"],
            "ttd_asset": "",
        }
    else:
        pej = conn.execute("SELECT * FROM master_pejabat WHERE kode=?", (letter["pejabat_kode"],)).fetchone()
        signer = {
            "a_n": pej["a_n"] if pej else "a.n. Dekan",
            "jabatan": pej["jabatan"] if pej else "",
            "nama": pej["nama_pejabat"] if pej else "",
            "nip": pej["nip"] if pej else "",
            "ttd_asset": pej["ttd_asset"] if pej else "",
        }

    # Check expiry if validity_days > 0
    is_valid = sub["status_surat"] == "Surat Terbit"
    sig_ok = (not sig) or (sig == sub["qr_sig"])
    validity_status = "VALID" if (is_valid and sig_ok) else ("INVALID_SIGNATURE" if not sig_ok else "NOT_ISSUED")
    expiry_date_str = ""
    if is_valid and int(letter["validity_days"] or 0) > 0 and sub["verified_at"]:
        try:
            vdt = datetime.datetime.strptime(sub["verified_at"][:10], "%Y-%m-%d")
            exp_dt = vdt + datetime.timedelta(days=int(letter["validity_days"]))
            expiry_date_str = format_indo_date(exp_dt.strftime("%Y-%m-%d"))[0]
            if datetime.datetime.now() > exp_dt:
                validity_status = "EXPIRED"
        except Exception:
            pass

    portal_url = get_portal_base_url(conn, base_url)
    view_url = f"{portal_url}/?page=surat&no={urllib.parse.quote(sub['nomor_ajuan'])}&sig={sub['qr_sig']}"
    return {
        "nomor_ajuan": sub["nomor_ajuan"],
        "nomor_surat_resmi": sub["nomor_surat_resmi"],
        "nama_surat": letter["nama_surat"],
        "kode": letter["kode"],
        "theme_color_hex": letter["theme_color_hex"],
        "accent_style": letter["accent_style"],
        "signature_mode": letter["signature_mode"],
        "status_surat": sub["status_surat"],
        "validity_status": validity_status,
        "validity_days": letter["validity_days"],
        "expiry_date": expiry_date_str,
        "tanggal_surat": sub["tanggal_surat"],
        "nama_pemohon": sub["nama_pemohon"],
        "nim_pemohon": sub["nim_pemohon"],
        "prodi_nama": sub["prodi_nama"],
        "jenjang": sub["jenjang"],
        "payload": payload,
        "tables": tables_dict,
        "signer": signer,
        "qr_svg": render_qr_svg(view_url, 132),
        "qr_url": view_url,
        "pdf_url": f"/drive/{urllib.parse.quote(sub['pdf_rel_path'])}" if sub["pdf_rel_path"] else "",
    }


def list_drive_tree(rel_root: str = "") -> List[Dict[str, Any]]:
    target = os.path.join(DRIVE_ROOT, *rel_root.split("/")) if rel_root else DRIVE_ROOT
    items: List[Dict[str, Any]] = []
    if not os.path.exists(target):
        return items
    for dp, dns, fns in os.walk(target):
        dns.sort()
        fns.sort()
        rel_dir = os.path.relpath(dp, DRIVE_ROOT).replace("\\", "/")
        if rel_dir == ".":
            rel_dir = ""
        files = []
        for f in fns:
            fp = os.path.join(dp, f)
            r_file = f"{rel_dir}/{f}".lstrip("/")
            files.append({
                "name": f,
                "rel_path": r_file,
                "size_bytes": os.path.getsize(win_safe_path(fp)),
                "url": f"/drive/{urllib.parse.quote(r_file)}",
            })
        items.append({"folder": rel_dir or "(Root local_drive)", "files": files, "subfolders": dns})
    return items


class PersuratanHandler(BaseHTTPRequestHandler):
    server_version = "FITKPersuratanLocal/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Quiet clean logging
        pass

    def _base_url(self) -> str:
        host = self.headers.get("Host") or f"localhost:{self.server.server_address[1]}"
        return f"http://{host}"

    def _send_json(self, code: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(self, code: int, data: bytes, ctype: str, download_name: Optional[str] = None) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if download_name:
            self.send_header("Content-Disposition", f'inline; filename="{download_name}"')
        self.end_headers()
        self.wfile.write(data)

    def _read_json_body(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", 0))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _get_auth_user(self, conn: sqlite3.Connection) -> Optional[sqlite3.Row]:
        auth = self.headers.get("Authorization", "")
        token = auth[7:].strip() if auth.startswith("Bearer ") else ""
        if not token:
            return None
        sess = conn.execute("SELECT * FROM sessions WHERE token=? AND expires_at > ?", (token, time.time())).fetchone()
        if not sess:
            return None
        return conn.execute(
            """SELECT u.*, p.nama_prodi, p.jenjang AS prodi_jenjang, p.nama_lengkap_upper AS prodi_upper
               FROM users u LEFT JOIN master_prodi p ON u.prodi_id = p.id
               WHERE u.id=? AND u.status='ACTIVE'""",
            (sess["user_id"],),
        ).fetchone()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        # Serve built React SPA root
        if path in ("/", "/index.html"):
            fp = os.path.join(DIST_DIR, "index.html")
            if os.path.exists(fp):
                self._send_bytes(200, open(fp, "rb").read(), "text/html; charset=utf-8")
            else:
                self._send_bytes(404, b"React build dist/index.html not found", "text/plain")
            return

        # Serve Vite compiled bundles (/assets/...) & images (/images/...)
        if path.startswith("/assets/"):
            rel = path[len("/assets/"):].lstrip("/")
            fp = os.path.abspath(os.path.join(DIST_DIR, "assets", *rel.split("/")))
            assets_base = os.path.abspath(os.path.join(DIST_DIR, "assets"))
            if not fp.startswith(assets_base) or not os.path.isfile(fp):
                self._send_bytes(404, b"Not found", "text/plain")
                return
            ctype, _ = mimetypes.guess_type(fp)
            if fp.endswith(".js"):
                ctype = "application/javascript; charset=utf-8"
            elif fp.endswith(".css"):
                ctype = "text/css; charset=utf-8"
            self._send_bytes(200, open(fp, "rb").read(), ctype or "application/octet-stream")
            return

        if path.startswith("/images/"):
            rel = urllib.parse.unquote(path[len("/images/"):]).lstrip("/")
            for base_img in (os.path.join(DIST_DIR, "images"), PUBLIC_IMG_DIR):
                fp = os.path.abspath(os.path.join(base_img, *rel.split("/")))
                if fp.startswith(os.path.abspath(base_img)) and os.path.isfile(fp):
                    ctype, _ = mimetypes.guess_type(fp)
                    self._send_bytes(200, open(fp, "rb").read(), ctype or "application/octet-stream")
                    return
            self._send_bytes(404, b"Image not found", "text/plain")
            return

        # Serve simulated Google Drive files (PDFs & Uploaded proofs)
        if path.startswith("/drive/"):
            rel = urllib.parse.unquote(path[len("/drive/"):]).lstrip("/")
            fp = os.path.abspath(os.path.join(DRIVE_ROOT, *rel.split("/")))
            if not fp.startswith(os.path.abspath(DRIVE_ROOT)) or not os.path.isfile(win_safe_path(fp)):
                self._send_bytes(404, b"File tidak ditemukan di local_drive", "text/plain")
                return
            ctype, _ = mimetypes.guess_type(fp)
            self._send_bytes(200, open(win_safe_path(fp), "rb").read(), ctype or "application/octet-stream", os.path.basename(fp))
            return

        conn = get_conn()
        try:
            if path == "/api/auth/me":
                u = self._get_auth_user(conn)
                if not u:
                    self._send_json(401, {"error": "Belum login atau sesi berakhir."})
                    return
                role = conn.execute("SELECT * FROM roles WHERE role_code=?", (u["role_code"],)).fetchone()
                u_dict = {k: u[k] for k in u.keys() if k not in ("password_hash", "password_salt")}
                u_dict["jenjang"] = u_dict.get("prodi_jenjang") or ""
                u_dict["role_name"] = role["role_name"] if role else u["role_code"]
                self._send_json(200, {"user": u_dict})
                return

            if path == "/api/bootstrap":
                dev_cand = qs.get("dev", [""])[0] or self.headers.get("X-Dev-Key", "")
                res_boot = build_masters_public(conn)
                res_boot["letters"] = build_active_letters(conn)
                res_boot["settings"] = get_public_site_settings(conn, dev_cand)
                self._send_json(200, res_boot)
                return

            if path == "/api/masters/public":
                self._send_json(200, build_masters_public(conn))
                return

            if path == "/api/masters/wilayah":
                level = (qs.get("level", ["prov"])[0]).lower()
                prov = qs.get("prov", [""])[0]
                kab = qs.get("kab", [""])[0]
                kec = qs.get("kec", [""])[0]
                if level == "prov":
                    rows = [r[0] for r in conn.execute("SELECT DISTINCT nama_prov FROM master_wilayah ORDER BY nama_prov")]
                elif level == "kab":
                    rows = [r[0] for r in conn.execute("SELECT DISTINCT nama_kab FROM master_wilayah WHERE nama_prov=? ORDER BY nama_kab", (prov,))]
                elif level == "kec":
                    rows = [r[0] for r in conn.execute("SELECT DISTINCT nama_kec FROM master_wilayah WHERE nama_prov=? AND nama_kab=? ORDER BY nama_kec", (prov, kab))]
                else:
                    rows = [r[0] for r in conn.execute("SELECT DISTINCT nama_kel FROM master_wilayah WHERE nama_prov=? AND nama_kab=? AND nama_kec=? ORDER BY nama_kel", (prov, kab, kec))]
                self._send_json(200, {"items": rows})
                return

            if path == "/api/masters/wilayah/search":
                q = f"%{qs.get('q', [''])[0].strip()}%"
                page = max(1, int(qs.get("page", ["1"])[0]))
                limit = 25
                offset = (page - 1) * limit
                rows = [
                    dict(r) for r in conn.execute(
                        "SELECT * FROM master_wilayah WHERE nama_prov LIKE ? OR nama_kab LIKE ? OR nama_kec LIKE ? OR nama_kel LIKE ? LIMIT ? OFFSET ?",
                        (q, q, q, q, limit, offset),
                    )
                ]
                total = conn.execute(
                    "SELECT COUNT(*) FROM master_wilayah WHERE nama_prov LIKE ? OR nama_kab LIKE ? OR nama_kec LIKE ? OR nama_kel LIKE ?",
                    (q, q, q, q),
                ).fetchone()[0]
                self._send_json(200, {"rows": rows, "total": total, "page": page})
                return

            if path == "/api/letters":
                self._send_json(200, {"letters": build_active_letters(conn)})
                return

            if path == "/api/public/tracking":
                q = qs.get("q", [""])[0].strip()
                if not q:
                    self._send_json(400, {"error": "Masukkan Nomor Ajuan atau Nomor Surat."})
                    return
                sub = conn.execute(
                    """SELECT s.*, l.nama_surat, l.theme_color_hex, l.requires_validation
                       FROM submissions s JOIN letter_types l ON s.letter_id = l.id
                       WHERE UPPER(s.nomor_ajuan)=UPPER(?) OR UPPER(s.nomor_surat_resmi)=UPPER(?)""",
                    (q, q),
                ).fetchone()
                if not sub:
                    self._send_json(404, {"error": f"Pengajuan dengan nomor '{q}' tidak ditemukan."})
                    return
                self._send_json(200, {
                    "tracking": {
                        "nomor_ajuan": sub["nomor_ajuan"],
                        "nomor_surat_resmi": sub["nomor_surat_resmi"],
                        "nama_surat": sub["nama_surat"],
                        "kode": sub["letter_code"],
                        "nama_pemohon": sub["nama_pemohon"],
                        "nim_pemohon": sub["nim_pemohon"],
                        "prodi_nama": sub["prodi_nama"],
                        "verifier_type": sub["verifier_type"],
                        "requires_validation": bool(sub["requires_validation"]),
                        "status_verifikasi": sub["status_verifikasi"],
                        "status_surat": sub["status_surat"],
                        "catatan": sub["catatan"],
                        "tanggal_surat": sub["tanggal_surat"],
                        "created_at": sub["created_at"],
                        "updated_at": sub["updated_at"],
                        "pdf_url": f"/drive/{urllib.parse.quote(sub['pdf_rel_path'])}" if sub["pdf_rel_path"] else "",
                        "view_url": f"/?page=surat&no={urllib.parse.quote(sub['nomor_ajuan'])}&sig={sub['qr_sig']}" if sub["status_surat"] == "Surat Terbit" else "",
                    }
                })
                return

            if path == "/api/public/surat":
                no = qs.get("no", [""])[0].strip()
                sig = qs.get("sig", [""])[0].strip()
                data = build_view_surat_data(conn, no, sig, self._base_url())
                if not data:
                    self._send_json(404, {"error": "Surat tidak ditemukan."})
                    return
                self._send_json(200, {"surat": data})
                return

            if path == "/api/submissions/mine":
                u = self._get_auth_user(conn)
                if not u:
                    self._send_json(401, {"error": "Unauthorized"})
                    return
                rows = [
                    dict(r) for r in conn.execute(
                        """SELECT s.*, l.nama_surat, l.theme_color_hex FROM submissions s
                           JOIN letter_types l ON s.letter_id = l.id
                           WHERE s.user_id=? OR LOWER(s.email_pemohon)=LOWER(?)
                           ORDER BY s.id DESC""",
                        (u["id"], u["email"]),
                    )
                ]
                for r in rows:
                    r["pdf_url"] = f"/drive/{urllib.parse.quote(r['pdf_rel_path'])}" if r["pdf_rel_path"] else ""
                    r["view_url"] = f"/?page=surat&no={urllib.parse.quote(r['nomor_ajuan'])}&sig={r['qr_sig']}" if r["status_surat"] == "Surat Terbit" else ""
                self._send_json(200, {"submissions": rows})
                return

            if path == "/api/verifier/queue":
                u = self._get_auth_user(conn)
                if not u or u["role_code"] not in ("SUPERADMIN", "VERIFIER_AKADEMIK", "VERIFIER_PRODI", "DOSEN"):
                    self._send_json(403, {"error": "Akses ditolak."})
                    return
                sql = """SELECT s.*, l.nama_surat, l.theme_color_hex, l.requires_validation
                         FROM submissions s JOIN letter_types l ON s.letter_id = l.id WHERE 1=1"""
                params: List[Any] = []
                if u["role_code"] == "VERIFIER_AKADEMIK":
                    sql += " AND s.verifier_type='AKADEMIK'"
                elif u["role_code"] == "VERIFIER_PRODI":
                    sql += " AND s.verifier_type='PRODI' AND s.assigned_prodi_id=?"
                    params.append(u["prodi_id"] or -1)
                elif u["role_code"] == "DOSEN" and u["prodi_id"]:
                    sql += " AND (s.assigned_prodi_id=? OR s.prodi_id=?)"
                    params.extend([u["prodi_id"], u["prodi_id"]])
                sql += " ORDER BY CASE WHEN s.status_surat='Menunggu Verifikasi' THEN 0 ELSE 1 END, s.id DESC"
                rows = [dict(r) for r in conn.execute(sql, params)]
                for r in rows:
                    r["payload"] = json.loads(r["payload_json"] or "{}")
                    r["table_rows"] = json.loads(r["table_rows_json"] or "[]")
                    r["files"] = json.loads(r["files_json"] or "[]")
                    r["pdf_url"] = f"/drive/{urllib.parse.quote(r['pdf_rel_path'])}" if r["pdf_rel_path"] else ""
                    r["view_url"] = f"/?page=surat&no={urllib.parse.quote(r['nomor_ajuan'])}&sig={r['qr_sig']}" if r["status_surat"] == "Surat Terbit" else ""
                self._send_json(200, {"queue": rows})
                return

            if path == "/api/verifier/users":
                u = self._get_auth_user(conn)
                if not u or u["role_code"] not in ("SUPERADMIN", "VERIFIER_AKADEMIK"):
                    self._send_json(403, {"error": "Khusus Superadmin atau Verifikator Akademik."})
                    return
                rows = [
                    dict(r)
                    for r in conn.execute(
                        """SELECT u.id, u.nim_nip, u.nama_lengkap, u.email, u.no_hp, u.prodi_id, u.role_code, u.status, u.created_at,
                                  p.nama_prodi, p.jenjang, p.jenjang AS prodi_jenjang, p.singkatan
                           FROM users u LEFT JOIN master_prodi p ON u.prodi_id=p.id
                           WHERE u.role_code='USER'
                           ORDER BY CASE WHEN u.status='PENDING' THEN 0 ELSE 1 END, u.id DESC LIMIT 250"""
                    )
                ]
                pending_cnt = conn.execute("SELECT COUNT(*) FROM users WHERE role_code='USER' AND status='PENDING'").fetchone()[0]
                self._send_json(200, {"users": rows, "pending_count": pending_cnt})
                return

            if path == "/api/email-outbox":
                # Local email preview inbox for testing without SMTP
                rows = [dict(r) for r in conn.execute("SELECT * FROM email_outbox ORDER BY id DESC LIMIT 60")]
                self._send_json(200, {"emails": rows})
                return

            # Superadmin GET endpoints
            if path.startswith("/api/admin/"):
                u = self._get_auth_user(conn)
                if not u or u["role_code"] != "SUPERADMIN":
                    self._send_json(403, {"error": "Khusus Superadmin."})
                    return

                if path == "/api/admin/stats":
                    raw_last = get_setting(conn, "nomor_induk_last", "")
                    last_induk = int(raw_last) if raw_last != "" else conn.execute("SELECT COALESCE(MAX(nomor_urut), 227) FROM nomor_induk_surat").fetchone()[0]
                    by_status = [dict(r) for r in conn.execute("SELECT status_surat, COUNT(*) AS cnt FROM submissions GROUP BY status_surat")]
                    by_letter = [dict(r) for r in conn.execute("SELECT letter_code, COUNT(*) AS cnt FROM submissions GROUP BY letter_code")]
                    induk_rows = [dict(r) for r in conn.execute("SELECT * FROM nomor_induk_surat ORDER BY id DESC, nomor_urut DESC LIMIT 30")]
                    for ir in induk_rows:
                        ir["pdf_url"] = (
                            ir["pdf_rel_path"]
                            if str(ir.get("pdf_rel_path") or "").startswith("http")
                            else (f"/drive/{urllib.parse.quote(ir['pdf_rel_path'])}" if ir.get("pdf_rel_path") else "")
                        )
                    last_row = conn.execute("SELECT nomor_surat_resmi FROM nomor_induk_surat ORDER BY id DESC LIMIT 1").fetchone()
                    last_resmi = last_row["nomor_surat_resmi"] if last_row else f"B-{last_induk}/F1/KM.01.3/IX/2026"
                    _, bul_r, bul_2, thn = format_indo_date()
                    fmt_def = get_setting(conn, "nomor_surat_pattern_default", "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}")
                    digits_cfg = int(get_setting(conn, "nomor_surat_digits", "0") or 0)
                    next_preview = (
                        fmt_def.replace("{{NOMOR}}", format_nomor_urut(last_induk + 1, digits_cfg))
                        .replace("{{BULAN_ROMAWI}}", bul_r)
                        .replace("{{BULAN_ANGKA}}", bul_2)
                        .replace("{{TAHUN}}", thn)
                    )
                    pending_users_cnt = conn.execute("SELECT COUNT(*) FROM users WHERE status='PENDING'").fetchone()[0]
                    self._send_json(200, {
                        "total_letters": conn.execute("SELECT COUNT(*) FROM letter_types").fetchone()[0],
                        "total_users": conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],
                        "pending_users_count": pending_users_cnt,
                        "total_submissions": conn.execute("SELECT COUNT(*) FROM submissions").fetchone()[0],
                        "pending_count": conn.execute("SELECT COUNT(*) FROM submissions WHERE status_surat='Menunggu Verifikasi'").fetchone()[0],
                        "last_nomor_induk": last_induk,
                        "last_nomor_surat_resmi": last_resmi,
                        "next_nomor_surat_preview": next_preview,
                        "portal_base_url": get_portal_base_url(conn),
                        "by_status": by_status,
                        "by_letter": by_letter,
                        "nomor_induk_list": induk_rows,
                    })
                    return

                if path == "/api/admin/export-surat":
                    start_date = qs.get("start_date", [""])[0].strip()
                    end_date = qs.get("end_date", [""])[0].strip()
                    filter_code = qs.get("letter_code", [""])[0].strip().upper()
                    include_unissued = qs.get("include_unissued", ["0"])[0].strip() == "1"

                    base_url = self._base_url().rstrip("/")
                    induk_rows = [dict(r) for r in conn.execute("SELECT * FROM nomor_induk_surat ORDER BY nomor_urut ASC, id ASC")]
                    subs_all = [dict(r) for r in conn.execute("SELECT * FROM submissions ORDER BY id ASC")]
                    lts_all = [dict(r) for r in conn.execute("SELECT id, kode, nama_surat FROM letter_types")]

                    sub_by_aj = {s["nomor_ajuan"]: s for s in subs_all}
                    lt_by_id = {l["id"]: l for l in lts_all}
                    lt_by_code = {str(l["kode"] or "").upper(): l for l in lts_all}

                    seen_aj = set()
                    export_rows: List[Dict[str, Any]] = []
                    for n in induk_rows:
                        seen_aj.add(n["nomor_ajuan"])
                        s_match = sub_by_aj.get(n["nomor_ajuan"], {})
                        dt_str = str(n.get("issued_at") or s_match.get("updated_at") or s_match.get("created_at") or "").strip()
                        date_only = dt_str[:10] if re.match(r"^\d{4}-\d{2}-\d{2}", dt_str) else ""
                        l_code = str(n.get("letter_code") or s_match.get("letter_code") or "").strip()
                        if filter_code and filter_code != "ALL" and l_code.upper() != filter_code:
                            continue
                        if start_date and (not date_only or date_only < start_date):
                            continue
                        if end_date and (not date_only or date_only > end_date):
                            continue

                        lt_meta = lt_by_code.get(l_code.upper()) or lt_by_id.get(s_match.get("letter_id"), {})
                        raw_rel = str(n.get("pdf_rel_path") or s_match.get("pdf_rel_path") or "").strip()
                        if raw_rel.startswith("http"):
                            pdf_link = raw_rel
                        elif raw_rel:
                            pdf_link = f"{base_url}/drive/{urllib.parse.quote(raw_rel)}"
                        else:
                            pdf_link = "-"
                        export_rows.append({
                            "nomor_urut": n.get("nomor_urut") if n.get("nomor_urut") not in (None, "") else "-",
                            "nomor_surat_resmi": n.get("nomor_surat_resmi") or "-",
                            "nomor_ajuan": n.get("nomor_ajuan") or "-",
                            "letter_code": l_code or "-",
                            "jenis_surat": n.get("jenis_surat") or lt_meta.get("nama_surat") or "-",
                            "judul_surat": n.get("judul_surat") or f"{n.get('jenis_surat') or l_code} - {n.get('nama_pemohon') or ''}".strip(),
                            "status": n.get("status") or s_match.get("status_surat") or "Surat Terbit",
                            "pdf_url": pdf_link,
                            "issued_at": dt_str,
                            "date_only": date_only,
                        })

                    if include_unissued:
                        for s in subs_all:
                            if s["nomor_ajuan"] in seen_aj:
                                continue
                            dt_str = str(s.get("updated_at") or s.get("created_at") or "").strip()
                            date_only = dt_str[:10] if re.match(r"^\d{4}-\d{2}-\d{2}", dt_str) else ""
                            l_code = str(s.get("letter_code") or "").strip()
                            if filter_code and filter_code != "ALL" and l_code.upper() != filter_code:
                                continue
                            if start_date and (not date_only or date_only < start_date):
                                continue
                            if end_date and (not date_only or date_only > end_date):
                                continue
                            lt_meta = lt_by_id.get(s.get("letter_id")) or lt_by_code.get(l_code.upper(), {})
                            j_surat = lt_meta.get("nama_surat") or l_code or "-"
                            export_rows.append({
                                "nomor_urut": "-",
                                "nomor_surat_resmi": s.get("nomor_surat_resmi") or "-",
                                "nomor_ajuan": s.get("nomor_ajuan") or "-",
                                "letter_code": l_code or "-",
                                "jenis_surat": j_surat,
                                "judul_surat": f"{j_surat} - {s.get('nama_pemohon') or ''}".strip(),
                                "status": s.get("status_surat") or "-",
                                "pdf_url": "-",
                                "issued_at": dt_str,
                                "date_only": date_only,
                            })

                    self._send_json(200, {"rows": export_rows, "total": len(export_rows)})
                    return

                if path == "/api/admin/settings":
                    raw_last = get_setting(conn, "nomor_induk_last", "")
                    last_induk = int(raw_last) if raw_last != "" else conn.execute("SELECT COALESCE(MAX(nomor_urut), 227) FROM nomor_induk_surat").fetchone()[0]
                    last_row = conn.execute("SELECT nomor_surat_resmi FROM nomor_induk_surat ORDER BY id DESC LIMIT 1").fetchone()
                    last_resmi = last_row["nomor_surat_resmi"] if last_row else f"B-{last_induk}/F1/KM.01.3/IX/2026"
                    _, bul_r, bul_2, thn = format_indo_date()
                    fmt_def = get_setting(conn, "nomor_surat_pattern_default", "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}")
                    digits_cfg = int(get_setting(conn, "nomor_surat_digits", "0") or 0)
                    next_preview = (
                        fmt_def.replace("{{NOMOR}}", format_nomor_urut(last_induk + 1, digits_cfg))
                        .replace("{{BULAN_ROMAWI}}", bul_r)
                        .replace("{{BULAN_ANGKA}}", bul_2)
                        .replace("{{TAHUN}}", thn)
                    )
                    dev_cand = qs.get("dev", [""])[0] or self.headers.get("X-Dev-Key", "")
                    self._send_json(200, {
                        "settings": {
                            "portal_base_url": get_portal_base_url(conn),
                            "nomor_induk_last": last_induk,
                            "nomor_surat_digits": digits_cfg,
                            "last_nomor_surat_resmi": last_resmi,
                            "nomor_surat_pattern_default": fmt_def,
                            "next_nomor_surat_preview": next_preview,
                            **get_public_site_settings(conn, dev_cand),
                            "maintenance_dev_key": get_setting(conn, "maintenance_dev_key", "fitk-dev-2026") or "fitk-dev-2026",
                        }
                    })
                    return

                if path == "/api/admin/users":
                    q_txt = qs.get("q", [""])[0].strip()
                    f_prodi = qs.get("prodi_id", [""])[0].strip()
                    f_role = qs.get("role_code", [""])[0].strip()
                    f_status = qs.get("status", [""])[0].strip()
                    page = max(1, int(qs.get("page", ["1"])[0] or 1))
                    psize_raw = qs.get("page_size", ["50"])[0]
                    page_size = 5000 if psize_raw in ("0", "all") else max(10, min(200, int(psize_raw or 50)))

                    where = ["1=1"]
                    params: List[Any] = []
                    if q_txt:
                        like_q = f"%{q_txt}%"
                        where.append("(LOWER(u.nama_lengkap) LIKE LOWER(?) OR LOWER(u.email) LIKE LOWER(?) OR LOWER(u.nim_nip) LIKE LOWER(?))")
                        params.extend([like_q, like_q, like_q])
                    if f_prodi:
                        where.append("u.prodi_id=?")
                        params.append(int(f_prodi))
                    if f_role:
                        where.append("u.role_code=?")
                        params.append(f_role)
                    if f_status:
                        where.append("u.status=?")
                        params.append(f_status)

                    w_sql = " AND ".join(where)
                    total_filtered = conn.execute(f"SELECT COUNT(*) FROM users u WHERE {w_sql}", params).fetchone()[0]
                    total_all = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
                    pending_cnt = conn.execute("SELECT COUNT(*) FROM users WHERE status='PENDING'").fetchone()[0]
                    prodi_counts = {
                        str(r["prodi_id"]): r["cnt"]
                        for r in conn.execute("SELECT prodi_id, COUNT(*) AS cnt FROM users WHERE prodi_id IS NOT NULL GROUP BY prodi_id")
                    }
                    role_counts = {
                        r["role_code"]: r["cnt"]
                        for r in conn.execute("SELECT role_code, COUNT(*) AS cnt FROM users GROUP BY role_code")
                    }
                    users = [dict(r) for r in conn.execute(
                        f"""SELECT u.id, u.nim_nip, u.nama_lengkap, u.email, u.no_hp, u.prodi_id, u.role_code, u.status, u.created_at,
                                  COALESCE(p.nama_prodi, '') AS nama_prodi,
                                  COALESCE(p.jenjang, '') AS jenjang,
                                  COALESCE(p.jenjang, '') AS prodi_jenjang,
                                  COALESCE(p.singkatan, '') AS singkatan
                           FROM users u LEFT JOIN master_prodi p ON u.prodi_id=p.id
                           WHERE {w_sql}
                           ORDER BY CASE WHEN u.status='PENDING' THEN 0 ELSE 1 END, u.id DESC
                           LIMIT ? OFFSET ?""",
                        [*params, page_size, (page - 1) * page_size],
                    )]
                    roles = [dict(r) for r in conn.execute("SELECT * FROM roles ORDER BY id")]
                    self._send_json(200, {
                        "users": users,
                        "total": total_filtered,
                        "total_all": total_all,
                        "pending_count": pending_cnt,
                        "prodi_counts": prodi_counts,
                        "role_counts": role_counts,
                        "page": page,
                        "page_size": page_size,
                        "roles": roles,
                    })
                    return

                if path == "/api/admin/letters":
                    letters = [dict(r) for r in conn.execute("SELECT * FROM letter_types ORDER BY id")]
                    for lt in letters:
                        fields = [dict(f) for f in conn.execute("SELECT * FROM form_fields WHERE letter_id=? ORDER BY order_no", (lt["id"],))]
                        for fl in fields:
                            fl["columns"] = [dict(c) for c in conn.execute("SELECT * FROM form_table_columns WHERE field_id=? ORDER BY order_no", (fl["id"],))] if fl["category"] == "COLUMN_GROUP" else []
                        lt["fields"] = fields
                    self._send_json(200, {"letters": letters})
                    return

                if path == "/api/admin/drive-tree":
                    self._send_json(200, {"tree": list_drive_tree()})
                    return

                if path == "/api/admin/audit-logs":
                    logs = [dict(r) for r in conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100")]
                    self._send_json(200, {"logs": logs})
                    return

                if path == "/api/admin/backup":
                    tables_export = [
                        "app_settings", "roles", "users",
                        "master_prodi", "master_kaprodi", "master_dosen", "master_pejabat",
                        "custom_masters", "custom_master_items",
                        "letter_types", "form_fields", "form_table_columns",
                        "nomor_induk_surat", "submissions", "email_outbox", "audit_logs",
                    ]
                    data_out = {}
                    counts = {}
                    for tbl in tables_export:
                        rows_t = [dict(r) for r in conn.execute(f"SELECT * FROM {tbl}")]
                        data_out[tbl] = rows_t
                        counts[tbl] = len(rows_t)
                    log_audit(conn, u["email"], u["role_code"], "EXPORT_BACKUP", "FULL_JSON", f"Tables={len(tables_export)}")
                    conn.commit()
                    self._send_json(200, {
                        "backup_meta": {
                            "app": "Persuratan Digital FITK UIN Jakarta",
                            "version": "2.0",
                            "exported_at": now_str(),
                            "exported_by": u["email"],
                            "counts": counts,
                        },
                        "data": data_out,
                    })
                    return

            self._send_json(404, {"error": f"Endpoint {path} tidak ditemukan."})
        finally:
            conn.close()

    def do_POST(self) -> None:
        self._handle_write("POST")

    def do_PUT(self) -> None:
        self._handle_write("PUT")

    def do_DELETE(self) -> None:
        self._handle_write("DELETE")

    def _handle_write(self, method: str) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)
        body = self._read_json_body() if method in ("POST", "PUT") else {}
        conn = get_conn()
        try:
            # --- AUTH ---
            if path == "/api/auth/login":
                ident = str(body.get("email", "")).strip()
                pwd = str(body.get("password", ""))
                u = conn.execute(
                    """SELECT u.*, p.nama_prodi, p.jenjang AS prodi_jenjang, p.nama_lengkap_upper AS prodi_upper
                       FROM users u LEFT JOIN master_prodi p ON u.prodi_id = p.id
                       WHERE LOWER(u.email)=LOWER(?) OR LOWER(TRIM(u.nim_nip))=LOWER(?)""",
                    (ident, ident),
                ).fetchone()
                if not u:
                    self._send_json(401, {"error": "Email/NIM atau password salah."})
                    return
                dev_cand = qs.get("dev", [""])[0] or self.headers.get("X-Dev-Key", "") or body.get("dev_key", "")
                if str(get_setting(conn, "maintenance_mode", "0")) == "1" and u["role_code"] != "SUPERADMIN" and not is_dev_key_valid(conn, dev_cand):
                    self._send_json(503, {"error": "Website sedang dalam pemeliharaan (Maintenance). Saat ini hanya Administrator atau akses Dev Preview yang dapat masuk."})
                    return
                if u["status"] == "PENDING":
                    self._send_json(403, {"error": "Akun Anda masih menunggu verifikasi oleh Superadmin atau Verifikator Tim Akademik."})
                    return
                if u["status"] != "ACTIVE":
                    self._send_json(403, {"error": "Akun dinonaktifkan atau ditolak oleh administrator."})
                    return
                _, calc_h = hash_password(pwd, u["password_salt"])
                if not secrets.compare_digest(calc_h, u["password_hash"]):
                    self._send_json(401, {"error": "Email/NIM atau password salah."})
                    return
                tok = secrets.token_urlsafe(32)
                conn.execute(
                    "INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?,?,?,?)",
                    (tok, u["id"], time.time() + 86400 * 7, now_str()),
                )
                log_audit(conn, u["email"], u["role_code"], "LOGIN", u["email"], "Berhasil masuk")
                conn.commit()
                role = conn.execute("SELECT * FROM roles WHERE role_code=?", (u["role_code"],)).fetchone()
                u_dict = {k: u[k] for k in u.keys() if k not in ("password_hash", "password_salt")}
                u_dict["jenjang"] = u_dict.get("prodi_jenjang") or ""
                u_dict["role_name"] = role["role_name"] if role else u["role_code"]
                self._send_json(200, {"token": tok, "user": u_dict})
                return

            if path == "/api/auth/register":
                dev_cand = qs.get("dev", [""])[0] or self.headers.get("X-Dev-Key", "") or body.get("dev_key", "")
                if str(get_setting(conn, "maintenance_mode", "0")) == "1" and not is_dev_key_valid(conn, dev_cand):
                    self._send_json(503, {"error": "Website sedang dalam pemeliharaan (Maintenance). Pendaftaran akun sementara ditutup."})
                    return
                nama = str(body.get("nama_lengkap", "")).strip().upper()
                nim = str(body.get("nim_nip", "")).strip()
                email = str(body.get("email", "")).strip().lower()
                pwd = str(body.get("password", ""))
                hp = str(body.get("no_hp", "")).strip()
                prodi_id = body.get("prodi_id") or None
                if not nama or not nim or not email or len(pwd) < 6:
                    self._send_json(400, {"error": "Nama lengkap, NIM/NIP, email valid, dan password minimal 6 karakter wajib diisi."})
                    return
                if conn.execute(
                    "SELECT id FROM users WHERE LOWER(email)=? OR (TRIM(nim_nip)!='' AND LOWER(TRIM(nim_nip))=LOWER(?))",
                    (email, nim),
                ).fetchone():
                    self._send_json(400, {"error": "NIM/NIP atau Email sudah terdaftar. Gunakan menu Lupa Password jika lupa kata sandi."})
                    return
                salt, h = hash_password(pwd)
                conn.execute(
                    "INSERT INTO users (nim_nip, nama_lengkap, email, password_salt, password_hash, no_hp, prodi_id, role_code, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (nim, nama, email, salt, h, hp, prodi_id, "USER", "PENDING", now_str()),
                )
                send_local_email(
                    conn, email,
                    "[Persuratan FITK] Pendaftaran Akun Diterima (Menunggu Verifikasi)",
                    f"Halo {nama},\n\nPendaftaran akun Anda pada Portal Persuratan Mahasiswa FITK UIN Jakarta telah kami terima.\nAkun Anda saat ini berstatus MENUNGGU VERIFIKASI oleh Superadmin atau Verifikator Tim Akademik.\nAnda akan menerima email pemberitahuan setelah akun diverifikasi.\nEmail Login: {email}\nNIM/NIP: {nim}\n",
                    "Registrasi",
                )
                conn.commit()
                self._send_json(201, {
                    "status": "PENDING",
                    "message": "Pendaftaran berhasil! Akun Anda menunggu verifikasi oleh Superadmin atau Verifikator Tim Akademik sebelum dapat digunakan untuk masuk.",
                })
                return

            if path == "/api/auth/forgot-password":
                email = str(body.get("email", "")).strip().lower()
                u = conn.execute("SELECT * FROM users WHERE LOWER(email)=?", (email,)).fetchone()
                if u:
                    raw_tok = secrets.token_urlsafe(18)
                    thash = hashlib.sha256(raw_tok.encode("utf-8")).hexdigest()
                    conn.execute(
                        "INSERT INTO password_reset_tokens (user_id, token_hash, raw_token, expires_at, created_at) VALUES (?,?,?,?,?)",
                        (u["id"], thash, raw_tok, time.time() + 900, now_str()),
                    )
                    portal_url = get_portal_base_url(conn, "https://surat-mahasiswa-fitk.pages.dev")
                    login_link = f"{portal_url}/?page=login"
                    reset_link = f"{portal_url}/?page=login&token={raw_tok}"
                    send_local_email(
                        conn, u["email"],
                        "[Persuratan FITK] Permintaan Reset Password",
                        f"Yth. {u['nama_lengkap']},\n\nKami menerima permintaan reset password akun Anda.\nTautan Portal Login: {login_link}\nTautan Langsung Reset (berlaku 15 menit): {reset_link}\nToken Reset: {raw_tok}\n\nAbaikan jika Anda tidak merasa meminta reset password.",
                        "Reset_Password",
                    )
                    conn.commit()
                self._send_json(200, {"message": "Jika email terdaftar, tautan reset password telah dikirim ke email Anda."})
                return

            if path == "/api/auth/reset-password":
                raw_tok = str(body.get("token", "")).strip()
                new_pwd = str(body.get("new_password", ""))
                if not raw_tok or len(new_pwd) < 6:
                    self._send_json(400, {"error": "Token valid dan password baru minimal 6 karakter wajib diisi."})
                    return
                thash = hashlib.sha256(raw_tok.encode("utf-8")).hexdigest()
                trow = conn.execute(
                    "SELECT * FROM password_reset_tokens WHERE token_hash=? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1",
                    (thash, time.time()),
                ).fetchone()
                if not trow:
                    self._send_json(400, {"error": "Token reset password tidak valid atau sudah kedaluwarsa."})
                    return
                salt, h = hash_password(new_pwd)
                conn.execute("UPDATE users SET password_salt=?, password_hash=? WHERE id=?", (salt, h, trow["user_id"]))
                conn.execute("UPDATE password_reset_tokens SET used_at=? WHERE id=?", (now_str(), trow["id"]))
                conn.execute("DELETE FROM sessions WHERE user_id=?", (trow["user_id"],))
                conn.commit()
                self._send_json(200, {"message": "Password berhasil diubah! Silakan login dengan password baru."})
                return

            # All following routes require authentication
            u = self._get_auth_user(conn)
            if not u:
                self._send_json(401, {"error": "Silakan login terlebih dahulu."})
                return

            if path == "/api/auth/logout":
                auth = self.headers.get("Authorization", "")
                if auth.startswith("Bearer "):
                    conn.execute("DELETE FROM sessions WHERE token=?", (auth[7:].strip(),))
                    conn.commit()
                self._send_json(200, {"ok": True})
                return

            # --- USER SUBMISSION PREVIEW (AUTO-APPROVE DRAFT CHECK) ---
            if path == "/api/submissions/preview" and method == "POST":
                if u["role_code"] in ("SUPERADMIN", "DOSEN"):
                    self._send_json(403, {"error": "Akun Admin dan Dosen tidak diperkenankan mengisi pengajuan surat."})
                    return
                letter_id = body.get("letter_id")
                letter = conn.execute("SELECT * FROM letter_types WHERE id=? AND status='Aktif'", (letter_id,)).fetchone()
                if not letter:
                    self._send_json(404, {"error": "Jenis surat tidak ditemukan atau nonaktif."})
                    return
                fields = conn.execute("SELECT * FROM form_fields WHERE letter_id=? AND status='Aktif' ORDER BY order_no", (letter["id"],)).fetchall()
                err, clean_payload, clean_tables, _ = validate_and_normalize_submission(
                    conn, letter, fields,
                    body.get("payload", {}), body.get("table_rows", {}), body.get("files", {}),
                )
                if err:
                    self._send_json(400, {"error": err})
                    return

                prodi_id, prodi_nama, jenjang, kap_info = resolve_prodi_and_kaprodi(conn, clean_payload, u["prodi_id"])
                tgl_surat, bulan_romawi, bulan_2digit, tahun = format_indo_date()
                nim_p = str(clean_payload.get("NIM Mahasiswa") or clean_payload.get("NIM") or u["nim_nip"] or "0000").strip()
                nomor_ajuan_prev = f"{letter['kode']}-{safe_fs_name(nim_p, 14)}-DRAFT"

                raw_last = get_setting(conn, "nomor_induk_last", "")
                if raw_last != "":
                    cur_last = int(raw_last)
                else:
                    row_mx = conn.execute("SELECT COALESCE(MAX(nomor_urut), 227) FROM nomor_induk_surat").fetchone()
                    cur_last = int(row_mx[0]) if row_mx else 227
                digits_cfg = int(get_setting(conn, "nomor_surat_digits", "0") or 0)
                nomor_urut_fmt = format_nomor_urut(cur_last + 1, digits_cfg)
                nomor_surat_prev = (
                    (letter["nomor_surat_pattern"] or "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}")
                    .replace("{{NOMOR}}", nomor_urut_fmt)
                    .replace("{{BULAN_ROMAWI}}", bulan_romawi)
                    .replace("{{BULAN_ANGKA}}", bulan_2digit)
                    .replace("{{TAHUN}}", tahun)
                )

                signer_dict = {"a_n": "a.n. Dekan", "jabatan": "", "nama": "", "nip": "-"}
                if letter["pejabat_kode"] == "KAPRODI":
                    signer_dict = {
                        "a_n": "a.n. Dekan",
                        "jabatan": f"Ketua Program Studi {prodi_nama}",
                        "nama": kap_info["nama_kaprodi"],
                        "nip": kap_info["nip_kaprodi"],
                    }
                else:
                    pej = conn.execute("SELECT * FROM master_pejabat WHERE kode=?", (letter["pejabat_kode"],)).fetchone()
                    if pej:
                        signer_dict = {
                            "a_n": pej["a_n"],
                            "jabatan": pej["jabatan"],
                            "nama": pej["nama_pejabat"],
                            "nip": pej["nip"],
                        }

                enriched = dict(clean_payload)
                enriched["Nomor Surat"] = nomor_surat_prev
                enriched["Nomor Ajuan"] = nomor_ajuan_prev
                enriched["Tanggal Surat"] = tgl_surat
                enriched["Bulan"] = bulan_romawi
                enriched["Tahun"] = tahun
                enriched["Nama Kaprodi"] = kap_info["nama_kaprodi"]
                enriched["NIP Kaprodi"] = kap_info["nip_kaprodi"]
                enriched["Link View Surat"] = "(Link verifikasi QR terbit otomatis)"
                enriched["TTL"] = f"{enriched.get('Tempat Lahir', '-')}, {enriched.get('Tanggal Lahir', '-')}"
                enriched["JENJANG_PRODI"] = f"{enriched.get('Jenjang', '')} - {enriched.get('Program Studi', '')}".strip(" -")
                enriched["ALAMAT_LENGKAP"] = ", ".join(
                    x for x in [
                        enriched.get("Alamat", ""),
                        f"RT {enriched.get('RT', '')}/RW {enriched.get('RW', '')}" if (enriched.get("RT") or enriched.get("RW")) else "",
                        enriched.get("Desa/Kelurahan", ""),
                        enriched.get("Kecamatan", ""),
                        enriched.get("Kabupaten/Kota", ""),
                        enriched.get("Provinsi", ""),
                        enriched.get("Kode Pos", ""),
                    ] if x
                )

                def _map_prev_line(line_txt: str) -> str:
                    out = str(line_txt or "")
                    for pk, pv in enriched.items():
                        out = out.replace(f"{{{{{pk}}}}}", str(pv))
                    out = out.replace("{{Nama Kaprodi}}", signer_dict.get("nama") or "-")
                    out = out.replace("{{NIP Kaprodi}}", signer_dict.get("nip") or "-")
                    out = re.sub(r"\{\{(QR_CODE|QR Code|QR)\}\}", "[QR Code Verifikasi]", out, flags=re.IGNORECASE)
                    return out

                tpl_cfg = json.loads(letter["template_body_json"] or "{}")
                tpl_doc_name = str(letter["template_doc_name"] or "").strip()
                docx_lines: List[str] = []
                if tpl_doc_name:
                    tpl_path = os.path.join(DRIVE_ROOT, "_SYSTEM_TEMPLATES", tpl_doc_name)
                    if os.path.isfile(tpl_path):
                        try:
                            with open(win_safe_path(tpl_path), "rb") as tf:
                                _, ptxt = extract_docx_placeholders(tf.read())
                                docx_lines = [ln.strip() for ln in ptxt.splitlines() if ln.strip()]
                        except Exception:
                            docx_lines = []

                table_keys = list(clean_tables.keys())
                placed_tbls = set()
                blocks: List[Dict[str, Any]] = []

                # Render identical PDF preview bytes using generate_letter_pdf_bytes
                kv_rows = []
                if tpl_cfg.get("kv_keys"):
                    for lbl, key in tpl_cfg["kv_keys"]:
                        kv_rows.append((_map_prev_line(lbl), str(enriched.get(key, "-"))))
                else:
                    for k, v in clean_payload.items():
                        if k != "Email Aktif" and not str(k).endswith("__other"):
                            kv_rows.append((k, str(enriched.get(k, v or "-"))))

                intro_paras = [_map_prev_line(p) for p in tpl_cfg.get("intro", [
                    "Dekan Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta menerangkan bahwa:"
                ])]
                raw_body_list = tpl_cfg.get("body", [
                    "adalah benar mahasiswa/civitas Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta.",
                    "Demikian surat ini dibuat agar dapat dipergunakan sebagaimana mestinya.",
                ])
                body_paras_pdf = []
                for p in raw_body_list:
                    matched_gn = next(
                        (gn for gn in table_keys if re.search(rf"\{{\{{\s*{re.escape(gn)}\s*\}}\}}", p, flags=re.IGNORECASE)),
                        None,
                    )
                    if matched_gn:
                        body_paras_pdf.append(p)
                    else:
                        body_paras_pdf.append(_map_prev_line(p))

                table_data_pdf = None
                if clean_tables:
                    first_k = next(iter(clean_tables))
                    trows_p = clean_tables[first_k]
                    if trows_p:
                        hdrs_p = ["No"] + list(trows_p[0].keys())
                        table_data_pdf = {
                            "key": first_k,
                            "title": f"Lampiran: {first_k}",
                            "headers": hdrs_p,
                            "rows": [[str(ir)] + [str(tr.get(h, "")) for h in hdrs_p[1:]] for ir, tr in enumerate(trows_p, 1)],
                        }

                pdf_b64_prev = ""
                try:
                    pdf_bytes_prev = generate_letter_pdf_bytes({
                        "title": _map_prev_line(tpl_cfg.get("title", letter["nama_surat"].upper())),
                        "nomor_surat": nomor_surat_prev,
                        "nomor_ajuan": nomor_ajuan_prev,
                        "tanggal_surat": tgl_surat,
                        "theme_color_hex": letter["theme_color_hex"],
                        "accent_style": letter["accent_style"],
                        "layout_type": letter["layout_type"],
                        "hal": _map_prev_line(tpl_cfg.get("hal_tpl", letter["nama_surat"])),
                        "lampiran": str(enriched.get("Lampiran", "1 Lembar")),
                        "intro_paragraphs": intro_paras,
                        "kv_rows": kv_rows,
                        "body_paragraphs": body_paras_pdf,
                        "signer": signer_dict,
                        "tembusan": tpl_cfg.get("tembusan", ["Dekan FITK;"]),
                        "catatan_list": tpl_cfg.get("catatan", []),
                        "qr_url": f"{self._base_url()}/?page=surat&preview=1",
                        "table_data": table_data_pdf,
                    })
                    pdf_b64_prev = base64.b64encode(pdf_bytes_prev).decode("ascii")
                except Exception:
                    pdf_b64_prev = ""

                if docx_lines:
                    for line in docx_lines:
                        matched_gn = next(
                            (gn for gn in table_keys if re.search(rf"\{{\{{\s*{re.escape(gn)}\s*\}}\}}", line, flags=re.IGNORECASE)),
                            None,
                        )
                        if matched_gn and clean_tables.get(matched_gn):
                            rem = re.sub(rf"\{{\{{\s*{re.escape(matched_gn)}\s*\}}\}}", "", line, flags=re.IGNORECASE).strip()
                            if rem:
                                blocks.append({"type": "text", "text": _map_prev_line(rem)})
                            blocks.append({"type": "table", "name": matched_gn, "with_heading": False, "rows": clean_tables[matched_gn]})
                            placed_tbls.add(matched_gn)
                        else:
                            blocks.append({"type": "text", "text": _map_prev_line(line)})
                    for gn in table_keys:
                        if gn not in placed_tbls and clean_tables.get(gn):
                            blocks.append({"type": "table", "name": gn, "with_heading": True, "rows": clean_tables[gn]})
                    self._send_json(200, {
                        "ok": True,
                        "preview": {
                            "source_kind": "DOCX",
                            "title": tpl_cfg.get("title", letter["nama_surat"]),
                            "nomor_surat_preview": nomor_surat_prev,
                            "nomor_ajuan_preview": nomor_ajuan_prev,
                            "tanggal_surat": tgl_surat,
                            "theme_color_hex": letter["theme_color_hex"],
                            "pdf_base64": pdf_b64_prev,
                            "blocks": blocks,
                            "kv_rows": [],
                            "signer": signer_dict,
                            "tembusan": [],
                            "clean_payload": clean_payload,
                            "clean_tables": clean_tables,
                        },
                    })
                    return

                for p in raw_body_list:
                    matched_gn = next(
                        (gn for gn in table_keys if re.search(rf"\{{\{{\s*{re.escape(gn)}\s*\}}\}}", p, flags=re.IGNORECASE)),
                        None,
                    )
                    if matched_gn and clean_tables.get(matched_gn):
                        rem = re.sub(rf"\{{\{{\s*{re.escape(matched_gn)}\s*\}}\}}", "", p, flags=re.IGNORECASE).strip()
                        if rem:
                            blocks.append({"type": "text", "text": _map_prev_line(rem)})
                        blocks.append({"type": "table", "name": matched_gn, "with_heading": False, "rows": clean_tables[matched_gn]})
                        placed_tbls.add(matched_gn)
                    else:
                        blocks.append({"type": "text", "text": _map_prev_line(p)})
                for gn in table_keys:
                    if gn not in placed_tbls and clean_tables.get(gn):
                        blocks.append({"type": "table", "name": gn, "with_heading": True, "rows": clean_tables[gn]})

                self._send_json(200, {
                    "ok": True,
                    "preview": {
                        "source_kind": "BUILDER",
                        "title": tpl_cfg.get("title", letter["nama_surat"]),
                        "nomor_surat_preview": nomor_surat_prev,
                        "nomor_ajuan_preview": nomor_ajuan_prev,
                        "tanggal_surat": tgl_surat,
                        "theme_color_hex": letter["theme_color_hex"],
                        "pdf_base64": pdf_b64_prev,
                        "intro": intro_paras,
                        "kv_rows": [[l, v] for l, v in kv_rows],
                        "blocks": blocks,
                        "signer": signer_dict,
                        "tembusan": tpl_cfg.get("tembusan", ["Dekan FITK;"]),
                        "clean_payload": clean_payload,
                        "clean_tables": clean_tables,
                    },
                })
                return

            # --- USER SUBMISSION ---
            if path == "/api/submissions" and method == "POST":
                if u["role_code"] in ("SUPERADMIN", "DOSEN"):
                    self._send_json(403, {"error": "Akun Admin dan Dosen tidak diperkenankan mengisi pengajuan surat."})
                    return
                dev_cand = qs.get("dev", [""])[0] or self.headers.get("X-Dev-Key", "") or body.get("dev_key", "")
                if str(get_setting(conn, "maintenance_mode", "0")) == "1" and not is_dev_key_valid(conn, dev_cand):
                    self._send_json(503, {"error": "Website sedang dalam pemeliharaan (Maintenance). Pengajuan surat sementara ditutup."})
                    return
                letter_id = body.get("letter_id")
                letter = conn.execute("SELECT * FROM letter_types WHERE id=? AND status='Aktif'", (letter_id,)).fetchone()
                if not letter:
                    self._send_json(404, {"error": "Jenis surat tidak ditemukan atau nonaktif."})
                    return
                fields = conn.execute("SELECT * FROM form_fields WHERE letter_id=? AND status='Aktif' ORDER BY order_no", (letter["id"],)).fetchall()

                err, clean_payload, clean_tables, staged_files = validate_and_normalize_submission(
                    conn, letter, fields,
                    body.get("payload", {}), body.get("table_rows", {}), body.get("files", {}),
                )
                if err:
                    self._send_json(400, {"error": err})
                    return

                nama_pemohon = str(clean_payload.get("Nama Lengkap") or clean_payload.get("Nama") or u["nama_lengkap"]).strip()
                nim_pemohon = str(clean_payload.get("NIM Mahasiswa") or clean_payload.get("NIM") or u["nim_nip"] or "0000").strip()
                email_pemohon = str(clean_payload.get("Email Aktif") or u["email"]).strip().lower()
                prodi_id, prodi_nama, jenjang, _ = resolve_prodi_and_kaprodi(conn, clean_payload, u["prodi_id"])

                # Generate Nomor Ajuan
                cnt = conn.execute("SELECT COUNT(*) FROM submissions WHERE letter_code=?", (letter["kode"],)).fetchone()[0] + 1
                nomor_ajuan = f"{letter['kode']}-{safe_fs_name(nim_pemohon, 14)}-{cnt:03d}"
                # ensure uniqueness
                while conn.execute("SELECT id FROM submissions WHERE nomor_ajuan=?", (nomor_ajuan,)).fetchone():
                    cnt += 1
                    nomor_ajuan = f"{letter['kode']}-{safe_fs_name(nim_pemohon, 14)}-{cnt:03d}"

                # Save uploaded files to _STAGING/{nomor_ajuan}/
                ts_tag = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
                staging_rel = f"_STAGING/{safe_fs_name(nomor_ajuan, 40)}"
                staging_abs = os.path.join(DRIVE_ROOT, *staging_rel.split("/"))
                os.makedirs(win_safe_path(staging_abs), exist_ok=True)
                saved_files: List[Dict[str, Any]] = []
                for fitem in staged_files:
                    raw_b = fitem.pop("_bytes")
                    s_name = f"{safe_fs_name(fitem['prefix'], 16)}_{safe_fs_name(nim_pemohon, 14)}_{ts_tag}.{fitem['ext'] or 'bin'}"
                    f_rel = f"{staging_rel}/{s_name}"
                    with open(win_safe_path(os.path.join(DRIVE_ROOT, *f_rel.split("/"))), "wb") as wf:
                        wf.write(raw_b)
                    fitem["saved_name"] = s_name
                    fitem["rel_path"] = f_rel
                    fitem["drive_url"] = f"/drive/{urllib.parse.quote(f_rel)}"
                    saved_files.append(fitem)

                req_val = bool(letter["requires_validation"])
                vtype = letter["verifier_type"] if req_val else "NONE"
                init_verif = "Menunggu Verifikasi Prodi" if (req_val and vtype == "PRODI") else ("Menunggu Verifikasi" if req_val else "Diterima")
                init_surat = "Menunggu Verifikasi" if req_val else "Proses Cetak"
                qr_sig = make_qr_sig(nomor_ajuan)

                conn.execute(
                    """INSERT INTO submissions (
                        nomor_ajuan, letter_id, letter_code, user_id, email_pemohon, nama_pemohon, nim_pemohon,
                        prodi_id, prodi_nama, jenjang, verifier_type, assigned_prodi_id,
                        status_verifikasi, status_surat, qr_sig, payload_json, table_rows_json, files_json,
                        created_at, updated_at
                    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (
                        nomor_ajuan, letter["id"], letter["kode"], u["id"], email_pemohon, nama_pemohon, nim_pemohon,
                        prodi_id, prodi_nama, jenjang, vtype, prodi_id if vtype == "PRODI" else None,
                        init_verif, init_surat, qr_sig,
                        json.dumps(clean_payload, ensure_ascii=False),
                        json.dumps(clean_tables, ensure_ascii=False),
                        json.dumps(saved_files, ensure_ascii=False),
                        now_str(), now_str(),
                    ),
                )
                sub_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
                log_audit(conn, u["email"], u["role_code"], "SUBMIT_LETTER", nomor_ajuan, f"{letter['kode']} (validasi={req_val})")

                result_info: Dict[str, Any] = {
                    "nomor_ajuan": nomor_ajuan,
                    "requires_validation": req_val,
                    "verifier_type": vtype,
                    "status_surat": init_surat,
                }
                if not req_val:
                    # Auto-approve & generate immediately!
                    pub = finalize_and_publish_letter(conn, sub_id, letter, self._base_url(), "SYSTEM_AUTO_APPROVE")
                    result_info.update(pub)
                    result_info["status_surat"] = "Surat Terbit"
                    result_info["message"] = "Surat tanpa validasi berhasil diterbitkan otomatis & dikirim ke email!"
                else:
                    result_info["message"] = f"Pengajuan {nomor_ajuan} berhasil dikirim ke antrean verifikasi ({vtype})."
                conn.commit()
                self._send_json(201, result_info)
                return

            # --- USER REVISION ---
            m_rev = re.fullmatch(r"/api/submissions/([^/]+)/revise", path)
            if m_rev and method == "POST":
                no_aj = urllib.parse.unquote(m_rev.group(1))
                sub = conn.execute("SELECT * FROM submissions WHERE nomor_ajuan=?", (no_aj,)).fetchone()
                if not sub or (sub["user_id"] != u["id"] and u["role_code"] != "SUPERADMIN"):
                    self._send_json(404, {"error": "Pengajuan tidak ditemukan."})
                    return
                if sub["status_surat"] != "Silahkan Revisi":
                    self._send_json(400, {"error": "Hanya pengajuan berstatus 'Silahkan Revisi' yang dapat direvisi."})
                    return
                letter = conn.execute("SELECT * FROM letter_types WHERE id=?", (sub["letter_id"],)).fetchone()
                fields = conn.execute("SELECT * FROM form_fields WHERE letter_id=? AND status='Aktif' ORDER BY order_no", (letter["id"],)).fetchall()
                existing_files = json.loads(sub["files_json"] or "[]")
                err, clean_payload, clean_tables, staged_files = validate_and_normalize_submission(
                    conn, letter, fields,
                    body.get("payload", {}), body.get("table_rows", {}), body.get("files", {}),
                    existing_files=existing_files,
                )
                if err:
                    self._send_json(400, {"error": err})
                    return

                ts_tag = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
                staging_rel = f"_STAGING/{safe_fs_name(no_aj, 40)}"
                os.makedirs(win_safe_path(os.path.join(DRIVE_ROOT, *staging_rel.split("/"))), exist_ok=True)
                saved_files: List[Dict[str, Any]] = []
                nim_p = str(clean_payload.get("NIM Mahasiswa") or sub["nim_pemohon"] or "0000")
                for fitem in staged_files:
                    if "_bytes" in fitem:
                        raw_b = fitem.pop("_bytes")
                        s_name = f"{safe_fs_name(fitem['prefix'], 16)}_{safe_fs_name(nim_p, 14)}_{ts_tag}.{fitem['ext'] or 'bin'}"
                        f_rel = f"{staging_rel}/{s_name}"
                        with open(win_safe_path(os.path.join(DRIVE_ROOT, *f_rel.split("/"))), "wb") as wf:
                            wf.write(raw_b)
                        fitem["saved_name"] = s_name
                        fitem["rel_path"] = f_rel
                        fitem["drive_url"] = f"/drive/{urllib.parse.quote(f_rel)}"
                    saved_files.append(fitem)

                prodi_id, prodi_nama, jenjang, _ = resolve_prodi_and_kaprodi(conn, clean_payload, sub["prodi_id"])
                vtype = letter["verifier_type"] if letter["requires_validation"] else "NONE"
                next_verif = "Menunggu Verifikasi Prodi" if vtype == "PRODI" else "Menunggu Verifikasi"
                conn.execute(
                    """UPDATE submissions SET
                        nama_pemohon=?, nim_pemohon=?, prodi_id=?, prodi_nama=?, jenjang=?,
                        assigned_prodi_id=?, status_verifikasi=?, status_surat='Menunggu Verifikasi',
                        payload_json=?, table_rows_json=?, files_json=?, revision_count=revision_count+1, updated_at=?
                       WHERE id=?""",
                    (
                        str(clean_payload.get("Nama Lengkap") or sub["nama_pemohon"]),
                        nim_p, prodi_id, prodi_nama, jenjang,
                        prodi_id if vtype == "PRODI" else None, next_verif,
                        json.dumps(clean_payload, ensure_ascii=False),
                        json.dumps(clean_tables, ensure_ascii=False),
                        json.dumps(saved_files, ensure_ascii=False),
                        now_str(), sub["id"],
                    ),
                )
                log_audit(conn, u["email"], u["role_code"], "REVISE_SUBMIT", no_aj, "Perbaikan dikirim ulang")
                conn.commit()
                self._send_json(200, {"message": "Perbaikan berhasil dikirim ulang ke verifikator."})
                return

            # --- VERIFIER USER APPROVAL (SUPERADMIN & VERIFIER_AKADEMIK) ---
            if path == "/api/verifier/users/decide" and method == "POST":
                if u["role_code"] not in ("SUPERADMIN", "VERIFIER_AKADEMIK"):
                    self._send_json(403, {"error": "Hanya Superadmin atau Verifikator Tim Akademik yang dapat memverifikasi akun pendaftar."})
                    return
                target_id = body.get("user_id")
                decision = str(body.get("decision", "APPROVE")).upper()
                target_u = conn.execute("SELECT * FROM users WHERE id=?", (target_id,)).fetchone()
                if not target_u:
                    self._send_json(404, {"error": "Pengguna tidak ditemukan."})
                    return
                new_status = "ACTIVE" if decision == "APPROVE" else "INACTIVE"
                conn.execute("UPDATE users SET status=? WHERE id=?", (new_status, target_u["id"]))
                portal_url = get_portal_base_url(conn, "https://surat-mahasiswa-fitk.pages.dev")
                if new_status == "ACTIVE":
                    send_local_email(
                        conn, target_u["email"],
                        "[Persuratan FITK] Akun Anda Telah Diverifikasi & Aktif",
                        f"Yth. {target_u['nama_lengkap']},\n\nAkun mahasiswa Anda telah diverifikasi oleh {u['nama_lengkap']}.\nSilakan login melalui:\n{portal_url}/?page=login\n\nEmail: {target_u['email']}\nNIM/NIP: {target_u['nim_nip']}\n",
                        "Verifikasi_Akun",
                    )
                else:
                    send_local_email(
                        conn, target_u["email"],
                        "[Persuratan FITK] Pendaftaran Akun Ditolak / Dinonaktifkan",
                        f"Yth. {target_u['nama_lengkap']},\n\nPendaftaran akun Anda belum disetujui. Alasan: {body.get('catatan') or '-'}.\n",
                        "Verifikasi_Akun",
                    )
                log_audit(conn, u["email"], u["role_code"], f"USER_VERIFY_{decision}", target_u["email"], new_status)
                conn.commit()
                self._send_json(200, {"message": f"Akun {target_u['nama_lengkap']} diubah ke status {new_status}."})
                return

            # --- VERIFIER DECISION ---
            if path == "/api/verifier/decide" and method == "POST":
                if u["role_code"] not in ("SUPERADMIN", "VERIFIER_AKADEMIK", "VERIFIER_PRODI", "DOSEN"):
                    self._send_json(403, {"error": "Anda tidak memiliki izin verifikasi."})
                    return
                no_aj = str(body.get("nomor_ajuan", "")).strip()
                decision = str(body.get("decision", "")).strip()  # Diterima | Revisi | Ditolak
                catatan = str(body.get("catatan", "")).strip()
                if decision not in ("Diterima", "Revisi", "Ditolak"):
                    self._send_json(400, {"error": "Keputusan harus Diterima, Revisi, atau Ditolak."})
                    return
                sub = conn.execute("SELECT * FROM submissions WHERE nomor_ajuan=?", (no_aj,)).fetchone()
                if not sub:
                    self._send_json(404, {"error": "Pengajuan tidak ditemukan."})
                    return
                if u["role_code"] == "VERIFIER_PRODI" and sub["assigned_prodi_id"] != u["prodi_id"]:
                    self._send_json(403, {"error": "Pengajuan ini bukan milik Program Studi Anda."})
                    return
                if u["role_code"] == "DOSEN" and u["prodi_id"] and sub["assigned_prodi_id"] != u["prodi_id"] and sub["prodi_id"] != u["prodi_id"]:
                    self._send_json(403, {"error": "Pengajuan ini bukan milik Program Studi binaan Anda."})
                    return
                if decision in ("Revisi", "Ditolak") and not catatan:
                    self._send_json(400, {"error": f"Catatan wajib diisi jika status {decision}."})
                    return

                letter = conn.execute("SELECT * FROM letter_types WHERE id=?", (sub["letter_id"],)).fetchone()
                if decision == "Diterima":
                    conn.execute("UPDATE submissions SET catatan=? WHERE id=?", (catatan, sub["id"]))
                    res = finalize_and_publish_letter(conn, sub["id"], letter, self._base_url(), u["email"])
                    log_audit(conn, u["email"], u["role_code"], "VERIFY_APPROVE", no_aj, f"Terbit: {res['nomor_surat_resmi']}")
                    conn.commit()
                    self._send_json(200, {"message": f"Pengajuan disetujui, surat terbit ({res['nomor_surat_resmi']}) & email dikirim!", **res})
                    return
                else:
                    st_surat = "Silahkan Revisi" if decision == "Revisi" else "Ditolak"
                    conn.execute(
                        "UPDATE submissions SET status_verifikasi=?, status_surat=?, catatan=?, verified_by=?, verified_at=?, updated_at=? WHERE id=?",
                        (decision, st_surat, catatan, u["email"], now_str(), now_str(), sub["id"]),
                    )
                    evars = {
                        "Nama Lengkap": sub["nama_pemohon"],
                        "NIM Mahasiswa": sub["nim_pemohon"],
                        "Nomor Ajuan": sub["nomor_ajuan"],
                        "Catatan": catatan,
                    }
                    if decision == "Revisi":
                        subj = render_email_vars(letter["email_subject_revision"] or f"[Revisi] {letter['nama_surat']} - {{{{Nomor Ajuan}}}}", evars)
                        ebody = render_email_vars(letter["email_body_revision"] or "Silakan revisi: {{Catatan}}", evars)
                    else:
                        subj = render_email_vars(letter["email_subject_rejected"] or f"[Ditolak] {letter['nama_surat']} - {{{{Nomor Ajuan}}}}", evars)
                        ebody = render_email_vars(letter["email_body_rejected"] or "Ditolak: {{Catatan}}", evars)
                    send_local_email(conn, sub["email_pemohon"], subj, ebody, decision, sub["nomor_ajuan"])
                    log_audit(conn, u["email"], u["role_code"], f"VERIFY_{decision.upper()}", no_aj, catatan)
                    conn.commit()
                    self._send_json(200, {"message": f"Status diubah menjadi {st_surat} dan email notifikasi dikirim ke {sub['email_pemohon']}."})
                    return

            # --- SUPERADMIN ENDPOINTS ---
            if path.startswith("/api/admin/"):
                if u["role_code"] != "SUPERADMIN":
                    self._send_json(403, {"error": "Khusus Superadmin."})
                    return

                if path == "/api/admin/settings" and method == "PUT":
                    if "portal_base_url" in body:
                        purl = str(body.get("portal_base_url") or "https://surat-mahasiswa-fitk.pages.dev").strip().rstrip("/")
                        set_setting(conn, "portal_base_url", purl)
                    if "nomor_induk_last" in body and body["nomor_induk_last"] != "":
                        n_last = max(0, int(body["nomor_induk_last"]))
                        set_setting(conn, "nomor_induk_last", str(n_last))
                    if "nomor_surat_pattern_default" in body and body["nomor_surat_pattern_default"]:
                        set_setting(conn, "nomor_surat_pattern_default", str(body["nomor_surat_pattern_default"]).strip())
                    if "nomor_surat_digits" in body and body["nomor_surat_digits"] != "":
                        d_cfg = max(0, min(8, int(body["nomor_surat_digits"] or 0)))
                        set_setting(conn, "nomor_surat_digits", str(d_cfg))
                    if "banner_enabled" in body:
                        be = "0" if (body["banner_enabled"] is False or str(body["banner_enabled"]) == "0") else "1"
                        set_setting(conn, "banner_enabled", be)
                    if "banner_image_url" in body:
                        set_setting(conn, "banner_image_url", str(body.get("banner_image_url") or "").strip())
                    if "banner_title" in body:
                        set_setting(conn, "banner_title", str(body.get("banner_title") or "Layanan Surat Mahasiswa FITK").strip())
                    if "banner_subtitle" in body:
                        set_setting(conn, "banner_subtitle", str(body.get("banner_subtitle") or "UIN Syarif Hidayatullah Jakarta").strip())
                    if "maintenance_mode" in body:
                        mm = "1" if (body["maintenance_mode"] is True or str(body["maintenance_mode"]) == "1") else "0"
                        set_setting(conn, "maintenance_mode", mm)
                    if "maintenance_message" in body:
                        set_setting(
                            conn,
                            "maintenance_message",
                            str(
                                body.get("maintenance_message")
                                or "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi."
                            ).strip(),
                        )
                    if "maintenance_dev_key" in body:
                        set_setting(conn, "maintenance_dev_key", str(body.get("maintenance_dev_key") or "").strip() or "fitk-dev-2026")
                    if "footer_copyright" in body:
                        set_setting(
                            conn,
                            "footer_copyright",
                            str(body.get("footer_copyright") or "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist").strip(),
                        )
                    log_audit(conn, u["email"], u["role_code"], "UPDATE_SETTINGS", "app_settings", json.dumps(body))
                    conn.commit()
                    cur_last = int(get_setting(conn, "nomor_induk_last", "227") or 227)
                    digits_cfg = int(get_setting(conn, "nomor_surat_digits", "0") or 0)
                    _, bul_r, bul_2, thn = format_indo_date()
                    fmt_def = get_setting(conn, "nomor_surat_pattern_default", "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}")
                    next_preview = (
                        fmt_def.replace("{{NOMOR}}", format_nomor_urut(cur_last + 1, digits_cfg))
                        .replace("{{BULAN_ROMAWI}}", bul_r)
                        .replace("{{BULAN_ANGKA}}", bul_2)
                        .replace("{{TAHUN}}", thn)
                    )
                    last_row = conn.execute("SELECT nomor_surat_resmi FROM nomor_induk_surat ORDER BY id DESC LIMIT 1").fetchone()
                    dev_cand = qs.get("dev", [""])[0] or self.headers.get("X-Dev-Key", "")
                    self._send_json(200, {
                        "message": "Pengaturan sistem berhasil disimpan.",
                        "settings": {
                            "portal_base_url": get_portal_base_url(conn),
                            "nomor_induk_last": cur_last,
                            "nomor_surat_digits": digits_cfg,
                            "last_nomor_surat_resmi": last_row["nomor_surat_resmi"] if last_row else f"B-{cur_last}/F1/KM.01.3/IX/2026",
                            "nomor_surat_pattern_default": fmt_def,
                            "next_nomor_surat_preview": next_preview,
                            **get_public_site_settings(conn, dev_cand),
                            "maintenance_dev_key": get_setting(conn, "maintenance_dev_key", "fitk-dev-2026") or "fitk-dev-2026",
                        },
                    })
                    return

                if path == "/api/admin/upload-banner" and method == "POST":
                    b64 = str(body.get("base64") or "")
                    if not b64:
                        self._send_json(400, {"error": "File gambar banner wajib dipilih."})
                        return
                    raw_name = str(body.get("name") or "banner_fitk.jpg")
                    ext = raw_name.rsplit(".", 1)[-1].lower() if "." in raw_name else "jpg"
                    if ext not in ("png", "jpg", "jpeg", "webp", "gif"):
                        ext = "jpg"
                    raw_b64 = b64.split(",", 1)[-1]
                    os.makedirs(PUBLIC_IMG_DIR, exist_ok=True)
                    fname = f"banner_custom_{int(time.time() * 1000)}.{ext}"
                    with open(win_safe_path(os.path.join(PUBLIC_IMG_DIR, fname)), "wb") as bf:
                        bf.write(base64.b64decode(raw_b64))
                    banner_url = f"/images/{fname}"
                    set_setting(conn, "banner_image_url", banner_url)
                    log_audit(conn, u["email"], u["role_code"], "UPLOAD_BANNER", fname, banner_url)
                    conn.commit()
                    self._send_json(200, {"ok": True, "url": banner_url, "message": "Gambar banner berhasil diunggah & diaktifkan!"})
                    return

                # 1. Users & Roles
                if path == "/api/admin/users" and method == "POST":
                    nama = str(body.get("nama_lengkap", "")).strip().upper()
                    nim = str(body.get("nim_nip", "")).strip()
                    email = str(body.get("email", "")).strip().lower()
                    pwd = str(body.get("password", "fitk2026"))
                    role_c = str(body.get("role_code", "USER")).strip().upper()
                    prodi_id = body.get("prodi_id") or None
                    status_u = str(body.get("status") or "ACTIVE").upper()
                    if not nama or not email:
                        self._send_json(400, {"error": "Nama dan email wajib diisi."})
                        return
                    if conn.execute(
                        "SELECT id FROM users WHERE LOWER(email)=? OR (TRIM(nim_nip)!='' AND LOWER(TRIM(nim_nip))=LOWER(?))",
                        (email, nim),
                    ).fetchone():
                        self._send_json(400, {"error": "Email atau NIM/NIP sudah digunakan akun lain."})
                        return
                    salt, h = hash_password(pwd)
                    conn.execute(
                        "INSERT INTO users (nim_nip, nama_lengkap, email, password_salt, password_hash, no_hp, prodi_id, role_code, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                        (nim, nama, email, salt, h, str(body.get("no_hp", "")), prodi_id, role_c, status_u, now_str()),
                    )
                    log_audit(conn, u["email"], u["role_code"], "CREATE_USER", email, f"Role: {role_c}")
                    conn.commit()
                    self._send_json(201, {"message": "Pengguna berhasil dibuat."})
                    return

                if path == "/api/admin/users/bulk-import" and method == "POST":
                    rows_in = body.get("rows") or []
                    if not isinstance(rows_in, list) or not rows_in:
                        self._send_json(400, {"error": "Tidak ada baris data pengguna untuk diimpor."})
                        return
                    prodi_rows = conn.execute("SELECT id, jenjang, nama_prodi, singkatan, nama_lengkap_upper FROM master_prodi").fetchall()
                    prodi_lookup: Dict[str, int] = {}
                    for pr in prodi_rows:
                        prodi_lookup[str(pr["id"])] = pr["id"]
                        if pr["singkatan"]:
                            prodi_lookup[str(pr["singkatan"]).strip().upper()] = pr["id"]
                        prodi_lookup[str(pr["nama_prodi"]).strip().upper()] = pr["id"]
                        prodi_lookup[str(pr["nama_lengkap_upper"]).strip().upper()] = pr["id"]
                        prodi_lookup[f"{pr['jenjang']} - {pr['nama_prodi']}".strip().upper()] = pr["id"]

                    seen_emails = {r[0].lower() for r in conn.execute("SELECT LOWER(email) FROM users").fetchall()}
                    seen_nims = {r[0].strip().lower() for r in conn.execute("SELECT LOWER(TRIM(nim_nip)) FROM users WHERE TRIM(nim_nip)!=''").fetchall()}
                    batch_insert: List[Tuple[Any, ...]] = []
                    skipped: List[str] = []
                    ts_now = now_str()
                    for idx, raw_r in enumerate(rows_in, 1):
                        nm = str(raw_r.get("nama_lengkap") or raw_r.get("Nama Lengkap") or "").strip().upper()
                        nim_v = str(raw_r.get("nim_nip") or raw_r.get("NIM / NIP") or raw_r.get("NIM/NIP") or "").strip()
                        em = str(raw_r.get("email") or raw_r.get("Email") or "").strip().lower()
                        pw = str(raw_r.get("password") or raw_r.get("Password") or "fitk2026").strip() or "fitk2026"
                        rc = str(raw_r.get("role_code") or raw_r.get("Role") or "USER").strip().upper()
                        if rc not in ("SUPERADMIN", "VERIFIER_AKADEMIK", "VERIFIER_PRODI", "DOSEN", "USER"):
                            rc = "USER"
                        p_raw = str(raw_r.get("prodi_id") or raw_r.get("prodi_kode") or raw_r.get("prodi") or raw_r.get("Prodi") or "").strip()
                        pid = prodi_lookup.get(p_raw.upper()) or prodi_lookup.get(p_raw)
                        st_raw = str(raw_r.get("status") or raw_r.get("Status") or "ACTIVE").strip().upper()
                        st = st_raw if st_raw in ("ACTIVE", "PENDING", "INACTIVE") else "ACTIVE"
                        hp = str(raw_r.get("no_hp") or raw_r.get("No HP") or "").strip()

                        if not nm or not em:
                            skipped.append(f"Baris {idx}: Nama atau Email kosong")
                            continue
                        if em in seen_emails or (nim_v and nim_v.lower() in seen_nims):
                            skipped.append(f"Baris {idx} ({em}): NIM/NIP atau Email duplikat")
                            continue
                        seen_emails.add(em)
                        if nim_v:
                            seen_nims.add(nim_v.lower())
                        salt, h = hash_password(pw, fast_bulk=True)
                        batch_insert.append((nim_v, nm, em, salt, h, hp, pid, rc, st, ts_now))

                    if batch_insert:
                        conn.executemany(
                            "INSERT INTO users (nim_nip, nama_lengkap, email, password_salt, password_hash, no_hp, prodi_id, role_code, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                            batch_insert,
                        )
                    log_audit(conn, u["email"], u["role_code"], "BULK_IMPORT_USERS", f"inserted={len(batch_insert)}", f"skipped={len(skipped)}")
                    conn.commit()
                    self._send_json(201, {
                        "inserted": len(batch_insert),
                        "skipped": len(skipped),
                        "skipped_samples": skipped[:10],
                        "message": f"Berhasil mengimpor {len(batch_insert)} pengguna ({len(skipped)} dilewati/duplikat).",
                    })
                    return

                if path == "/api/admin/users/bulk-action" and method == "POST":
                    act = str(body.get("action") or "").upper()
                    ids = [int(x) for x in (body.get("user_ids") or []) if str(x).isdigit()]
                    if not ids:
                        self._send_json(400, {"error": "Pilih minimal satu akun terlebih dahulu."})
                        return
                    safe_ids = [i for i in ids if i != u["id"]]
                    if not safe_ids:
                        self._send_json(400, {"error": "Tidak dapat memodifikasi akun Superadmin yang sedang aktif."})
                        return
                    ph = ",".join("?" for _ in safe_ids)
                    if act == "VERIFY":
                        conn.execute(f"UPDATE users SET status='ACTIVE' WHERE id IN ({ph})", safe_ids)
                        conn.commit()
                        self._send_json(200, {"message": f"{len(safe_ids)} akun telah diverifikasi (ACTIVE)."})
                        return
                    if act == "RESET_PASSWORD":
                        new_pwd = str(body.get("new_password") or "fitk2026").strip() or "fitk2026"
                        for uid_i in safe_ids:
                            salt, h = hash_password(new_pwd)
                            conn.execute("UPDATE users SET password_salt=?, password_hash=? WHERE id=?", (salt, h, uid_i))
                        conn.commit()
                        self._send_json(200, {"message": f"Password untuk {len(safe_ids)} akun direset."})
                        return
                    if act == "DELETE":
                        conn.execute(f"DELETE FROM sessions WHERE user_id IN ({ph})", safe_ids)
                        conn.execute(f"DELETE FROM users WHERE id IN ({ph})", safe_ids)
                        log_audit(conn, u["email"], u["role_code"], "BULK_DELETE_USERS", ",".join(map(str, safe_ids)), f"count={len(safe_ids)}")
                        conn.commit()
                        self._send_json(200, {"message": f"{len(safe_ids)} akun berhasil dihapus."})
                        return
                    self._send_json(400, {"error": f"Aksi bulk '{act}' tidak dikenal."})
                    return

                m_uid = re.fullmatch(r"/api/admin/users/(\d+)", path)
                if m_uid and method == "PUT":
                    uid = int(m_uid.group(1))
                    nama_up = str(body.get("nama_lengkap") or "").strip().upper()
                    nim_up = str(body.get("nim_nip") or "").strip()
                    email_up = str(body.get("email") or "").strip().lower()
                    dup = conn.execute(
                        "SELECT id FROM users WHERE id!=? AND ((LOWER(email)=? AND ?!='') OR (TRIM(nim_nip)!='' AND LOWER(TRIM(nim_nip))=LOWER(?)))",
                        (uid, email_up, email_up, nim_up),
                    ).fetchone()
                    if dup:
                        self._send_json(400, {"error": "Email atau NIM/NIP sudah digunakan akun lain."})
                        return
                    if email_up:
                        conn.execute(
                            "UPDATE users SET nama_lengkap=?, nim_nip=?, email=?, role_code=?, prodi_id=?, status=? WHERE id=?",
                            (nama_up, nim_up, email_up, body.get("role_code"), body.get("prodi_id") or None, body.get("status", "ACTIVE"), uid),
                        )
                    else:
                        conn.execute(
                            "UPDATE users SET nama_lengkap=?, nim_nip=?, role_code=?, prodi_id=?, status=? WHERE id=?",
                            (nama_up, nim_up, body.get("role_code"), body.get("prodi_id") or None, body.get("status", "ACTIVE"), uid),
                        )
                    log_audit(conn, u["email"], u["role_code"], "UPDATE_USER", str(uid), f"Role={body.get('role_code')}")
                    conn.commit()
                    self._send_json(200, {"message": "Data pengguna diperbarui."})
                    return

                if m_uid and method == "DELETE":
                    uid = int(m_uid.group(1))
                    if uid == u["id"]:
                        self._send_json(400, {"error": "Tidak dapat menghapus akun yang sedang login."})
                        return
                    conn.execute("DELETE FROM sessions WHERE user_id=?", (uid,))
                    conn.execute("DELETE FROM users WHERE id=?", (uid,))
                    log_audit(conn, u["email"], u["role_code"], "DELETE_USER", str(uid), "Deleted")
                    conn.commit()
                    self._send_json(200, {"message": "Pengguna berhasil dihapus."})
                    return

                m_ureset = re.fullmatch(r"/api/admin/users/(\d+)/reset-password", path)
                if m_ureset and method == "POST":
                    uid = int(m_ureset.group(1))
                    target_u = conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
                    if not target_u:
                        self._send_json(404, {"error": "User tidak ditemukan."})
                        return
                    new_pwd = str(body.get("new_password", "")).strip() or "fitk2026"
                    salt, h = hash_password(new_pwd)
                    conn.execute("UPDATE users SET password_salt=?, password_hash=? WHERE id=?", (salt, h, uid))
                    send_local_email(conn, target_u["email"], "[Persuratan FITK] Reset Password oleh Admin", f"Password Anda direset oleh admin menjadi: {new_pwd}", "Admin_Reset")
                    conn.commit()
                    self._send_json(200, {"message": f"Password untuk {target_u['email']} direset menjadi '{new_pwd}'."})
                    return

                if path == "/api/admin/roles" and method == "POST":
                    rc = str(body.get("role_code", "")).strip().upper().replace(" ", "_")
                    rn = str(body.get("role_name", "")).strip()
                    if not rc or not rn:
                        self._send_json(400, {"error": "Kode dan nama role wajib diisi."})
                        return
                    conn.execute(
                        "INSERT INTO roles (role_code, role_name, description, permissions_json, allowed_letter_codes_json, is_system) VALUES (?,?,?,?,?,0)",
                        (rc, rn, body.get("description", ""), json.dumps(body.get("permissions", [])), json.dumps(body.get("allowed_letter_codes", ["*"]))),
                    )
                    conn.commit()
                    self._send_json(201, {"message": "Role baru berhasil dibuat."})
                    return

                # 2. Custom Database (Masters CRUD + Hard Refresh)
                if path == "/api/admin/sync-sheets" and method == "POST":
                    pub = build_masters_public(conn)
                    lets = build_active_letters(conn)
                    self._send_json(200, {
                        "ok": True,
                        "message": "Refresh keras selesai! Seluruh data Master & Surat dimuat ulang langsung dari database.",
                        "auto_assigned": 0,
                        "bootstrap": {
                            **pub,
                            "letters": lets,
                            "settings": get_public_site_settings(conn, qs.get("dev", [""])[0] or self.headers.get("X-Dev-Key", "")),
                        },
                    })
                    return

                if path == "/api/admin/custom-masters" and method == "POST":
                    mc = str(body.get("master_code", "")).strip().upper().replace(" ", "_")
                    if not mc.startswith("MASTER_"):
                        mc = "MASTER_" + mc
                    mn = str(body.get("master_name", "")).strip()
                    cols = body.get("columns") or ["Nama"]
                    if not mn:
                        self._send_json(400, {"error": "Nama master wajib diisi."})
                        return
                    if conn.execute("SELECT id FROM custom_masters WHERE master_code=?", (mc,)).fetchone():
                        self._send_json(400, {"error": f"Kode {mc} sudah ada."})
                        return
                    cur_cm = conn.execute(
                        "INSERT INTO custom_masters (master_code, master_name, description, columns_json, is_system, created_at) VALUES (?,?,?,?,0,?)",
                        (mc, mn, body.get("description", ""), json.dumps(cols, ensure_ascii=False), now_str()),
                    )
                    log_audit(conn, u["email"], u["role_code"], "CREATE_CUSTOM_MASTER", mc, mn)
                    conn.commit()
                    self._send_json(201, {"ok": True, "id": cur_cm.lastrowid, "message": f"Custom Master '{mn}' ({mc}) berhasil dibuat."})
                    return

                m_cmdel = re.fullmatch(r"/api/admin/custom-masters/(\d+)", path)
                if m_cmdel and method == "DELETE":
                    mid = int(m_cmdel.group(1))
                    conn.execute("DELETE FROM custom_master_items WHERE master_id=?", (mid,))
                    conn.execute("DELETE FROM custom_masters WHERE id=?", (mid,))
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Custom Master berhasil dihapus."})
                    return

                m_cmi = re.fullmatch(r"/api/admin/custom-masters/(\d+)/items", path)
                if m_cmi and method == "POST":
                    mid = int(m_cmi.group(1))
                    data_obj = body.get("data", {})
                    cur_cmi = conn.execute(
                        "INSERT INTO custom_master_items (master_id, data_json, is_active, sort_order) VALUES (?,?,1,0)",
                        (mid, json.dumps(data_obj, ensure_ascii=False)),
                    )
                    conn.commit()
                    self._send_json(201, {"ok": True, "id": cur_cmi.lastrowid, "message": "Data master ditambahkan."})
                    return

                m_cmid = re.fullmatch(r"/api/admin/custom-masters/items/(\d+)", path)
                if m_cmid and method == "PUT":
                    conn.execute(
                        "UPDATE custom_master_items SET data_json=? WHERE id=?",
                        (json.dumps(body.get("data", {}), ensure_ascii=False), int(m_cmid.group(1))),
                    )
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Item master diperbarui."})
                    return
                if m_cmid and method == "DELETE":
                    conn.execute("DELETE FROM custom_master_items WHERE id=?", (int(m_cmid.group(1)),))
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Item master dihapus."})
                    return

                if path == "/api/admin/master/prodi" and method == "POST":
                    jen = str(body.get("jenjang", "S1")).strip()
                    nm = str(body.get("nama_prodi", "")).strip()
                    sk = str(body.get("singkatan", "")).strip().upper()
                    upper_nm = f"{nm.upper()} ({sk})" if sk else nm.upper()
                    kap_id = body.get("kaprodi_id") or None
                    v_uid = body.get("verifier_user_id") or None
                    cur_pr = conn.execute(
                        "INSERT INTO master_prodi (jenjang, nama_prodi, singkatan, nama_lengkap_upper, kaprodi_id, verifier_user_id, status) VALUES (?,?,?,?,?,?,?)",
                        (jen, nm, sk, upper_nm, kap_id, v_uid, "Aktif"),
                    )
                    conn.commit()
                    self._send_json(201, {"ok": True, "id": cur_pr.lastrowid, "message": "Prodi ditambahkan."})
                    return

                m_prodi = re.fullmatch(r"/api/admin/master/prodi/(\d+)", path)
                if m_prodi and method == "PUT":
                    pid = int(m_prodi.group(1))
                    cur = conn.execute("SELECT * FROM master_prodi WHERE id=?", (pid,)).fetchone()
                    if not cur:
                        self._send_json(404, {"error": "Prodi tidak ditemukan."})
                        return
                    jen = str(body.get("jenjang", cur["jenjang"])).strip()
                    nm = str(body.get("nama_prodi", cur["nama_prodi"])).strip()
                    sk = str(body.get("singkatan", cur["singkatan"])).strip().upper()
                    upper_nm = f"{nm.upper()} ({sk})" if sk else nm.upper()
                    kap_id = body.get("kaprodi_id", cur["kaprodi_id"]) or None
                    conn.execute(
                        "UPDATE master_prodi SET jenjang=?, nama_prodi=?, singkatan=?, nama_lengkap_upper=?, kaprodi_id=?, status=? WHERE id=?",
                        (jen, nm, sk, upper_nm, kap_id, body.get("status", cur["status"]), pid),
                    )
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Prodi diperbarui."})
                    return
                if m_prodi and method == "DELETE":
                    conn.execute("DELETE FROM master_prodi WHERE id=?", (int(m_prodi.group(1)),))
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Prodi dihapus."})
                    return

                if path == "/api/admin/master/kaprodi" and method == "POST":
                    nip_val = str(body.get("nip_nrp") or body.get("nip") or "").strip()
                    email_val = str(body.get("email") or body.get("email_kaprodi") or "").strip()
                    tugas_val = str(body.get("tugas_tambahan") or "").strip()
                    cur_kp = conn.execute(
                        "INSERT INTO master_kaprodi (nama_kaprodi, nip_nrp, tugas_tambahan, email, status) VALUES (?,?,?,?,?)",
                        (str(body.get("nama_kaprodi") or "").strip(), nip_val, tugas_val, email_val, "Aktif"),
                    )
                    conn.commit()
                    self._send_json(201, {"ok": True, "id": cur_kp.lastrowid, "message": "Kaprodi ditambahkan."})
                    return

                m_kap = re.fullmatch(r"/api/admin/master/kaprodi/(\d+)", path)
                if m_kap and method == "PUT":
                    kid = int(m_kap.group(1))
                    cur = conn.execute("SELECT * FROM master_kaprodi WHERE id=?", (kid,)).fetchone()
                    if not cur:
                        self._send_json(404, {"error": "Kaprodi tidak ditemukan."})
                        return
                    conn.execute(
                        "UPDATE master_kaprodi SET nama_kaprodi=?, nip_nrp=?, tugas_tambahan=?, email=?, status=? WHERE id=?",
                        (
                            body.get("nama_kaprodi", cur["nama_kaprodi"]),
                            body.get("nip_nrp", body.get("nip", cur["nip_nrp"])),
                            body.get("tugas_tambahan", cur["tugas_tambahan"]),
                            body.get("email", body.get("email_kaprodi", cur["email"])),
                            body.get("status", cur["status"]),
                            kid,
                        ),
                    )
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Kaprodi diperbarui."})
                    return
                if m_kap and method == "DELETE":
                    conn.execute("DELETE FROM master_kaprodi WHERE id=?", (int(m_kap.group(1)),))
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Kaprodi dihapus."})
                    return

                if path == "/api/admin/master/dosen" and method == "POST":
                    cur_ds = conn.execute(
                        "INSERT INTO master_dosen (nama_pegawai, status, kategori, jenis_kepegawaian) VALUES (?,?,?,?)",
                        (str(body.get("nama_pegawai") or "").strip(), body.get("status", "Aktif"), body.get("kategori", "Dosen"), body.get("jenis_kepegawaian", "Dosen FITK")),
                    )
                    conn.commit()
                    self._send_json(201, {"ok": True, "id": cur_ds.lastrowid, "message": "Dosen ditambahkan."})
                    return

                m_dos = re.fullmatch(r"/api/admin/master/dosen/(\d+)", path)
                if m_dos and method == "PUT":
                    did = int(m_dos.group(1))
                    cur = conn.execute("SELECT * FROM master_dosen WHERE id=?", (did,)).fetchone()
                    if not cur:
                        self._send_json(404, {"error": "Dosen tidak ditemukan."})
                        return
                    conn.execute(
                        "UPDATE master_dosen SET nama_pegawai=?, status=?, kategori=?, jenis_kepegawaian=? WHERE id=?",
                        (
                            body.get("nama_pegawai", cur["nama_pegawai"]),
                            body.get("status", cur["status"]),
                            body.get("kategori", cur["kategori"]),
                            body.get("jenis_kepegawaian", cur["jenis_kepegawaian"]),
                            did,
                        ),
                    )
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Dosen diperbarui."})
                    return
                if m_dos and method == "DELETE":
                    conn.execute("DELETE FROM master_dosen WHERE id=?", (int(m_dos.group(1)),))
                    conn.commit()
                    self._send_json(200, {"ok": True, "message": "Dosen dihapus."})
                    return

                if path == "/api/admin/master/pejabat" and method == "POST":
                    kode_p = str(body.get("kode", "")).strip().upper().replace(" ", "_")
                    if not kode_p or not body.get("nama_pejabat"):
                        self._send_json(400, {"error": "Kode dan Nama Pejabat wajib diisi."})
                        return
                    ttd_val = str(body.get("ttd_asset") or "").strip()
                    if body.get("ttd_base64"):
                        b64_part = str(body["ttd_base64"]).split(",")[-1]
                        img_name = f"ttd_{safe_fs_name(kode_p, 20).lower()}.png"
                        os.makedirs(PUBLIC_IMG_DIR, exist_ok=True)
                        raw_img = base64.b64decode(b64_part)
                        with open(win_safe_path(os.path.join(PUBLIC_IMG_DIR, img_name)), "wb") as imgf:
                            imgf.write(raw_img)
                        dist_img = os.path.join(DIST_DIR, "images")
                        if os.path.isdir(dist_img):
                            with open(win_safe_path(os.path.join(dist_img, img_name)), "wb") as imgf2:
                                imgf2.write(raw_img)
                        ttd_val = img_name
                    conn.execute(
                        "INSERT INTO master_pejabat (kode, a_n, jabatan, nama_pejabat, nip, pangkat_gol, ttd_asset) VALUES (?,?,?,?,?,?,?)",
                        (kode_p, body.get("a_n", "a.n. Dekan"), body.get("jabatan", ""), body.get("nama_pejabat"), body.get("nip", "-"), body.get("pangkat_gol", ""), ttd_val),
                    )
                    conn.commit()
                    self._send_json(201, {"message": "Pejabat penandatangan ditambahkan."})
                    return

                m_pej = re.fullmatch(r"/api/admin/master/pejabat/(\d+)", path)
                if m_pej and method == "PUT":
                    pid = int(m_pej.group(1))
                    cur_p = conn.execute("SELECT * FROM master_pejabat WHERE id=?", (pid,)).fetchone()
                    if not cur_p:
                        self._send_json(404, {"error": "Pejabat tidak ditemukan."})
                        return
                    ttd_val = str(body.get("ttd_asset", cur_p["ttd_asset"]) or "").strip()
                    kode_p = str(body.get("kode", cur_p["kode"])).strip().upper().replace(" ", "_")
                    if body.get("ttd_base64"):
                        b64_part = str(body["ttd_base64"]).split(",")[-1]
                        img_name = f"ttd_{safe_fs_name(kode_p, 20).lower()}.png"
                        os.makedirs(PUBLIC_IMG_DIR, exist_ok=True)
                        raw_img = base64.b64decode(b64_part)
                        with open(win_safe_path(os.path.join(PUBLIC_IMG_DIR, img_name)), "wb") as imgf:
                            imgf.write(raw_img)
                        dist_img = os.path.join(DIST_DIR, "images")
                        if os.path.isdir(dist_img):
                            with open(win_safe_path(os.path.join(dist_img, img_name)), "wb") as imgf2:
                                imgf2.write(raw_img)
                        ttd_val = img_name
                    conn.execute(
                        "UPDATE master_pejabat SET kode=?, a_n=?, jabatan=?, nama_pejabat=?, nip=?, pangkat_gol=?, ttd_asset=? WHERE id=?",
                        (kode_p, body.get("a_n", cur_p["a_n"]), body.get("jabatan", cur_p["jabatan"]), body.get("nama_pejabat", cur_p["nama_pejabat"]), body.get("nip", cur_p["nip"]), body.get("pangkat_gol", cur_p["pangkat_gol"]), ttd_val, pid),
                    )
                    conn.commit()
                    self._send_json(200, {"message": "Data pejabat diperbarui."})
                    return

                if m_pej and method == "DELETE":
                    conn.execute("DELETE FROM master_pejabat WHERE id=?", (int(m_pej.group(1)),))
                    conn.commit()
                    self._send_json(200, {"message": "Data pejabat dihapus."})
                    return

                # 3. Template DOCX inspector
                if path == "/api/admin/parse-docx" and method == "POST":
                    b64 = str(body.get("base64", "")).split(",")[-1]
                    raw_b = base64.b64decode(b64)
                    phs, preview_txt = extract_docx_placeholders(raw_b)
                    # Save uploaded template into local_drive/_SYSTEM_TEMPLATES
                    tdir = os.path.join(DRIVE_ROOT, "_SYSTEM_TEMPLATES")
                    os.makedirs(tdir, exist_ok=True)
                    tname = safe_fs_name(body.get("name", "template.docx"), 48)
                    with open(win_safe_path(os.path.join(tdir, tname)), "wb") as tf:
                        tf.write(raw_b)
                    self._send_json(200, {"placeholders": phs, "preview_text": preview_txt, "saved_name": tname})
                    return

                # 4. Custom Form & Letter Builder (Create / Update Letter Type + Fields + Columns)
                if path == "/api/admin/letters" and method == "POST":
                    kode = str(body.get("kode", "")).strip().upper().replace(" ", "-")
                    nama = str(body.get("nama_surat", "")).strip()
                    if not kode or not nama:
                        self._send_json(400, {"error": "Kode dan Nama Surat wajib diisi."})
                        return
                    if conn.execute("SELECT id FROM letter_types WHERE kode=?", (kode,)).fetchone():
                        self._send_json(400, {"error": f"Kode surat '{kode}' sudah digunakan."})
                        return
                    req_val = 1 if body.get("requires_validation", True) else 0
                    vtype = body.get("verifier_type", "AKADEMIK") if req_val else "NONE"
                    tpl_body = body.get("template_body") or {
                        "title": nama.upper(),
                        "intro": ["Dekan Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta menerangkan bahwa:"],
                        "kv_keys": [],
                        "body": [body.get("template_custom_paragraph", "adalah benar mahasiswa/i Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta.")],
                        "tembusan": ["Dekan FITK;"],
                        "catatan": [],
                    }
                    conn.execute(
                        """INSERT INTO letter_types (
                            kode, nama_surat, kategori, deskripsi, status, requires_validation, verifier_type,
                            nomor_ajuan_pattern, nomor_surat_pattern, theme_color_hex, accent_style,
                            signature_mode, pejabat_kode, layout_type, template_source_type, template_link,
                            template_doc_name, template_body_json, folder_besar, subfolder_pattern, validity_days,
                            email_subject_approved, email_body_approved, email_subject_revision, email_body_revision,
                            email_subject_rejected, email_body_rejected, created_at, updated_at
                        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                        (
                            kode, nama, body.get("kategori", "Custom"), body.get("deskripsi", ""),
                            body.get("status", "Aktif"), req_val, vtype,
                            body.get("nomor_ajuan_pattern", "{{KODE}}-{{NIM}}-{{SEQ}}"),
                            body.get("nomor_surat_pattern", "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}"),
                            body.get("theme_color_hex", "#1d4ed8"), body.get("accent_style", "RIBBON"),
                            body.get("signature_mode", "TTD_STEMPEL"), body.get("pejabat_kode", "KABAG_TU"),
                            body.get("layout_type", "SURAT_KETERANGAN"), body.get("template_source_type", "UPLOAD"),
                            body.get("template_link", ""), body.get("template_doc_name", ""),
                            json.dumps(tpl_body, ensure_ascii=False),
                            body.get("folder_besar", FOLDER_BESAR_DEFAULT),
                            body.get("subfolder_pattern", "{{NOMOR_AJUAN}} - {{NAMA}}"),
                            int(body.get("validity_days") or 0),
                            body.get("email_subject_approved", f"[Terbit] {nama} - {{{{Nomor Ajuan}}}}"),
                            body.get("email_body_approved", f"Yth. {{{{Nama Lengkap}}}},\n\n{nama} Anda telah terbit.\nLink PDF: {{{{Link PDF}}}}\nLink View Surat: {{{{Link View Surat}}}}"),
                            body.get("email_subject_revision", f"[Revisi] {nama} - {{{{Nomor Ajuan}}}}"),
                            body.get("email_body_revision", "Mohon revisi: {{Catatan}}"),
                            body.get("email_subject_rejected", f"[Ditolak] {nama} - {{{{Nomor Ajuan}}}}"),
                            body.get("email_body_rejected", "Maaf ajuan ditolak: {{Catatan}}"),
                            now_str(), now_str(),
                        ),
                    )
                    new_lid = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
                    _save_letter_fields(conn, new_lid, body.get("fields", []))
                    log_audit(conn, u["email"], u["role_code"], "CREATE_LETTER_TYPE", kode, nama)
                    conn.commit()
                    self._send_json(201, {"id": new_lid, "message": f"Jenis surat '{nama}' berhasil dibuat!"})
                    return

                m_lid = re.fullmatch(r"/api/admin/letters/(\d+)", path)
                if m_lid and method == "PUT":
                    lid = int(m_lid.group(1))
                    req_val = 1 if body.get("requires_validation", True) else 0
                    vtype = body.get("verifier_type", "AKADEMIK") if req_val else "NONE"
                    tpl_body = body.get("template_body")
                    if tpl_body is not None:
                        tpl_json = json.dumps(tpl_body, ensure_ascii=False)
                        conn.execute("UPDATE letter_types SET template_body_json=? WHERE id=?", (tpl_json, lid))

                    conn.execute(
                        """UPDATE letter_types SET
                            nama_surat=?, kategori=?, deskripsi=?, status=?, requires_validation=?, verifier_type=?,
                            nomor_surat_pattern=?, theme_color_hex=?, accent_style=?, signature_mode=?,
                            pejabat_kode=?, layout_type=?, template_source_type=?, template_link=?,
                            template_doc_name=?, folder_besar=?, subfolder_pattern=?, validity_days=?,
                            email_subject_approved=?, email_body_approved=?,
                            email_subject_revision=?, email_body_revision=?,
                            email_subject_rejected=?, email_body_rejected=?, updated_at=?
                           WHERE id=?""",
                        (
                            body.get("nama_surat"), body.get("kategori", "Umum"), body.get("deskripsi", ""),
                            body.get("status", "Aktif"), req_val, vtype,
                            body.get("nomor_surat_pattern", "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}"),
                            body.get("theme_color_hex", "#1d4ed8"), body.get("accent_style", "RIBBON"),
                            body.get("signature_mode", "TTD_STEMPEL"), body.get("pejabat_kode", "KABAG_TU"),
                            body.get("layout_type", "SURAT_KETERANGAN"), body.get("template_source_type", "UPLOAD"),
                            body.get("template_link", ""), body.get("template_doc_name", ""),
                            body.get("folder_besar", FOLDER_BESAR_DEFAULT),
                            body.get("subfolder_pattern", "{{NOMOR_AJUAN}} - {{NAMA}}"),
                            int(body.get("validity_days") or 0),
                            body.get("email_subject_approved", ""), body.get("email_body_approved", ""),
                            body.get("email_subject_revision", ""), body.get("email_body_revision", ""),
                            body.get("email_subject_rejected", ""), body.get("email_body_rejected", ""),
                            now_str(), lid,
                        ),
                    )
                    if "fields" in body:
                        conn.execute("DELETE FROM form_fields WHERE letter_id=?", (lid,))
                        _save_letter_fields(conn, lid, body["fields"])
                    log_audit(conn, u["email"], u["role_code"], "UPDATE_LETTER_TYPE", str(lid), body.get("nama_surat", ""))
                    conn.commit()
                    self._send_json(200, {"message": "Konfigurasi surat & form berhasil disimpan!"})
                    return

                if m_lid and method == "DELETE":
                    lid = int(m_lid.group(1))
                    conn.execute("DELETE FROM form_table_columns WHERE letter_id=?", (lid,))
                    conn.execute("DELETE FROM form_fields WHERE letter_id=?", (lid,))
                    conn.execute("DELETE FROM letter_types WHERE id=?", (lid,))
                    log_audit(conn, u["email"], u["role_code"], "DELETE_LETTER_TYPE", str(lid), "Deleted")
                    conn.commit()
                    self._send_json(200, {"message": "Format surat berhasil dihapus."})
                    return

                if path == "/api/admin/restore" and method == "POST":
                    pkg = body.get("backup") if isinstance(body.get("backup"), dict) else body
                    data_in = pkg.get("data") if isinstance(pkg.get("data"), dict) else pkg
                    if not isinstance(data_in, dict) or not any(
                        k in data_in for k in ("users", "custom_masters", "letter_types", "master_prodi")
                    ):
                        self._send_json(400, {"error": "Format file JSON backup tidak valid."})
                        return

                    restore_order = [
                        "app_settings", "roles", "master_kaprodi", "master_prodi", "master_dosen", "master_pejabat",
                        "custom_masters", "custom_master_items", "users",
                        "letter_types", "form_fields", "form_table_columns",
                        "nomor_induk_surat", "submissions", "email_outbox", "audit_logs",
                    ]
                    restored_counts = {}
                    for tbl in restore_order:
                        if tbl not in data_in or not isinstance(data_in[tbl], list):
                            continue
                        cols_info = conn.execute(f"PRAGMA table_info({tbl})").fetchall()
                        valid_cols = [c["name"] for c in cols_info]
                        if not valid_cols:
                            continue
                        conn.execute(f"DELETE FROM {tbl}")
                        rows_in = data_in[tbl]
                        if rows_in:
                            placeholders = ",".join("?" for _ in valid_cols)
                            col_sql = ",".join(valid_cols)
                            sql_ins = f"INSERT INTO {tbl} ({col_sql}) VALUES ({placeholders})"
                            tuples = [
                                tuple(r.get(vc) for vc in valid_cols)
                                for r in rows_in if isinstance(r, dict)
                            ]
                            if tuples:
                                conn.executemany(sql_ins, tuples)
                        restored_counts[tbl] = len(rows_in)

                    # Ensure active superadmin stays available so current session keeps working
                    if not conn.execute("SELECT id FROM users WHERE LOWER(email)=LOWER(?)", (u["email"],)).fetchone():
                        conn.execute(
                            """INSERT INTO users (id, nim_nip, nama_lengkap, email, password_salt, password_hash, no_hp, prodi_id, role_code, status, created_at)
                               VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                            (
                                u["id"], u["nim_nip"], u["nama_lengkap"], u["email"],
                                u["password_salt"], u["password_hash"], u["no_hp"],
                                u["prodi_id"], "SUPERADMIN", "ACTIVE", u["created_at"],
                            ),
                        )
                    log_audit(conn, u["email"], u["role_code"], "RESTORE_BACKUP", "FULL_JSON", json.dumps(restored_counts))
                    conn.commit()
                    self._send_json(200, {
                        "message": "Backup berhasil dipulihkan ke database!",
                        "restored": restored_counts,
                    })
                    return

                if path == "/api/admin/reset-default" and method == "POST":
                    if str(body.get("confirm_text", "")).strip().upper() != "RESET":
                        self._send_json(400, {"error": "Ketik kata RESET pada kolom konfirmasi untuk melanjutkan."})
                        return
                    delete_letters = bool(body.get("delete_letters", True))

                    # 1. Remove uploaded & generated files in DRIVE_ROOT (preserve system folders)
                    deleted_files = 0
                    keep_sys = {"_SYSTEM_TEMPLATES"}
                    if os.path.isdir(win_safe_path(DRIVE_ROOT)):
                        for entry in os.listdir(win_safe_path(DRIVE_ROOT)):
                            epath = os.path.join(DRIVE_ROOT, entry)
                            if entry in keep_sys:
                                continue
                            if entry in ("_STAGING", "_TEMPLATES"):
                                if entry == "_TEMPLATES" and not delete_letters:
                                    continue
                                if os.path.isdir(win_safe_path(epath)):
                                    for sub_e in os.listdir(win_safe_path(epath)):
                                        sp = os.path.join(epath, sub_e)
                                        if os.path.isdir(win_safe_path(sp)):
                                            for _, _, fls in os.walk(win_safe_path(sp)):
                                                deleted_files += len(fls)
                                            shutil.rmtree(win_safe_path(sp), ignore_errors=True)
                                        else:
                                            deleted_files += 1
                                            try:
                                                os.remove(win_safe_path(sp))
                                            except Exception:
                                                pass
                                continue
                            # Letter archives (Arsip_Surat & any custom Folder Besar)
                            if os.path.isdir(win_safe_path(epath)):
                                for _, _, fls in os.walk(win_safe_path(epath)):
                                    deleted_files += len(fls)
                                shutil.rmtree(win_safe_path(epath), ignore_errors=True)
                            else:
                                deleted_files += 1
                                try:
                                    os.remove(win_safe_path(epath))
                                except Exception:
                                    pass
                    os.makedirs(win_safe_path(os.path.join(DRIVE_ROOT, FOLDER_BESAR_DEFAULT)), exist_ok=True)
                    os.makedirs(win_safe_path(os.path.join(DRIVE_ROOT, "_STAGING")), exist_ok=True)

                    # 2. Clear transactional, uploaded, generated, & non-superadmin user tables
                    #    KEEP Master-Master (prodi, kaprodi, dosen, pejabat, wilayah) & Custom Database (custom_masters, custom_master_items)!
                    conn.execute("DELETE FROM submissions")
                    conn.execute("DELETE FROM nomor_induk_surat")
                    conn.execute("DELETE FROM email_outbox")
                    conn.execute("DELETE FROM password_reset_tokens")
                    auth_hdr = self.headers.get("Authorization", "")
                    cur_tok = auth_hdr[7:].strip() if auth_hdr.startswith("Bearer ") else ""
                    conn.execute("DELETE FROM sessions WHERE token != ?", (cur_tok,))
                    conn.execute("DELETE FROM users WHERE role_code != 'SUPERADMIN'")
                    if delete_letters:
                        conn.execute("DELETE FROM form_table_columns")
                        conn.execute("DELETE FROM form_fields")
                        conn.execute("DELETE FROM letter_types")
                    conn.execute("DELETE FROM audit_logs")
                    set_setting(conn, "nomor_induk_last", "0")
                    set_setting(conn, "nomor_surat_digits", "0")
                    log_audit(conn, u["email"], u["role_code"], "RESET_TO_DEFAULT", "SYSTEM", f"deleted_files={deleted_files}, delete_letters={delete_letters}")
                    conn.commit()

                    self._send_json(200, {
                        "message": "Sistem berhasil di-reset ke kondisi default. Seluruh data pengajuan, berkas upload, PDF terbit, dan akun non-superadmin telah dihapus; Master Data & Custom Database tetap aman.",
                        "deleted_files_count": deleted_files,
                        "preserved": {
                            "master_prodi": conn.execute("SELECT COUNT(*) FROM master_prodi").fetchone()[0],
                            "master_kaprodi": conn.execute("SELECT COUNT(*) FROM master_kaprodi").fetchone()[0],
                            "master_dosen": conn.execute("SELECT COUNT(*) FROM master_dosen").fetchone()[0],
                            "master_pejabat": conn.execute("SELECT COUNT(*) FROM master_pejabat").fetchone()[0],
                            "custom_masters": conn.execute("SELECT COUNT(*) FROM custom_masters").fetchone()[0],
                            "custom_master_items": conn.execute("SELECT COUNT(*) FROM custom_master_items").fetchone()[0],
                        },
                    })
                    return

            self._send_json(404, {"error": f"Endpoint {method} {path} tidak ditemukan."})
        finally:
            conn.close()


def _save_letter_fields(conn: sqlite3.Connection, letter_id: int, fields: List[Dict[str, Any]]) -> None:
    for idx, f in enumerate(fields, 1):
        label = str(f.get("label", f"Field {idx}")).strip()
        pkey = str(f.get("placeholder_key") or label).strip()
        cat = str(f.get("category", "TEXT")).upper()
        conn.execute(
            """INSERT INTO form_fields (
                letter_id, order_no, label, placeholder_key, category, sub_type, text_case,
                is_number_only, min_digit, max_digit, input_format, is_required, error_message,
                input_placeholder, options_source, master_code, cascade_parent_key, allow_other,
                custom_options_json, allowed_extensions, max_file_size_mb, file_prefix, prefill_key, status
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                letter_id, idx, label, pkey, cat,
                f.get("sub_type", "SHORT_TEXT"), f.get("text_case", "NONE"),
                1 if f.get("is_number_only") else 0,
                int(f["min_digit"]) if f.get("min_digit") not in (None, "") else None,
                int(f["max_digit"]) if f.get("max_digit") not in (None, "") else None,
                f.get("input_format", "PLAIN"), 1 if f.get("is_required", True) else 0,
                f.get("error_message", f"{label} wajib diisi"), f.get("input_placeholder", ""),
                f.get("options_source", "CUSTOM"), f.get("master_code", ""),
                f.get("cascade_parent_key", ""), 1 if f.get("allow_other") else 0,
                json.dumps(f.get("custom_options", []), ensure_ascii=False),
                f.get("allowed_extensions", "pdf,png,jpg,jpeg"),
                float(f.get("max_file_size_mb") or 2.0),
                f.get("file_prefix", "FILE"), f.get("prefill_key", ""), f.get("status", "Aktif"),
            ),
        )
        fid = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
        if cat == "COLUMN_GROUP":
            for c_idx, col in enumerate(f.get("columns", []), 1):
                raw_opts = col.get("custom_options")
                if raw_opts is None and col.get("custom_options_json"):
                    try:
                        raw_opts = json.loads(col.get("custom_options_json") or "[]")
                    except Exception:
                        raw_opts = []
                conn.execute(
                    """INSERT INTO form_table_columns (
                        field_id, letter_id, order_no, col_header, sub_type, text_case, is_number_only,
                        min_digit, max_digit, options_source, master_code, cascade_parent_col_header,
                        allow_other, custom_options_json, input_format, is_required
                    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (
                        fid, letter_id, c_idx, col.get("col_header", f"Kolom {c_idx}"),
                        col.get("sub_type", "SHORT_TEXT"), col.get("text_case", "NONE"),
                        1 if col.get("is_number_only") else 0,
                        int(col["min_digit"]) if col.get("min_digit") not in (None, "") else None,
                        int(col["max_digit"]) if col.get("max_digit") not in (None, "") else None,
                        col.get("options_source", "CUSTOM"), col.get("master_code", ""),
                        col.get("cascade_parent_col_header", ""), 1 if col.get("allow_other") else 0,
                        json.dumps(raw_opts or [], ensure_ascii=False),
                        col.get("input_format", "PLAIN"),
                        1 if col.get("is_required", True) else 0,
                    ),
                )


def run_server(port: int = DEFAULT_PORT) -> ThreadingHTTPServer:
    seed_all(force_reset=False)
    srv = ThreadingHTTPServer(("127.0.0.1", port), PersuratanHandler)
    return srv


if __name__ == "__main__":
    import webbrowser
    port = int(os.environ.get("PORT", DEFAULT_PORT))
    srv = run_server(port)
    url = f"http://localhost:{port}/"
    print(f"==========================================================")
    print(f" FITK Persuratan Digital - Local Preview Server Aktif!")
    print(f" URL Aplikasi : {url}")
    print(f" Database SQLite : {DB_PATH}")
    print(f" Folder Drive Lokal : {DRIVE_ROOT}")
    print(f" Tekan Ctrl+C untuk menghentikan server.")
    print(f"==========================================================")
    try:
        webbrowser.open(url)
    except Exception:
        pass
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
        srv.server_close()
