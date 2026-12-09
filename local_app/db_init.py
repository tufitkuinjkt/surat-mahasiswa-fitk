"""Database initialization and seeding for FITK Persuratan Digital Local Preview.

Reads real master data and historical records from the workspace .xlsx files
into local_app/data/persuratan_fitk.db (SQLite) and creates sample subfolders/PDFs
inside local_app/local_drive/_FOLDER_BESAR_SURAT.
"""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import sqlite3
import time
import xml.etree.ElementTree as ET
import zipfile
from typing import Any, Dict, List, Optional, Tuple

from qr_pdf import generate_letter_pdf_bytes

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
WORKSPACE_DIR = os.path.dirname(BASE_DIR)
DATA_DIR = os.path.join(BASE_DIR, "data")
DRIVE_ROOT = os.path.join(BASE_DIR, "local_drive")
FOLDER_BESAR_DEFAULT = "Arsip_Surat"
DB_PATH = os.path.join(DATA_DIR, "persuratan_fitk.db")


def safe_fs_name(val: str, max_len: int = 36) -> str:
    cleaned = "".join(ch if (ch.isalnum() or ch in " -_.") else "_" for ch in str(val or "")).strip(" .")
    return cleaned[:max_len].strip() or "item"


def win_safe_path(p: str) -> str:
    ap = os.path.abspath(p)
    if os.name == "nt" and not ap.startswith("\\\\?\\") and len(ap) >= 240:
        return "\\\\?\\" + ap
    return ap

NS_S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def hash_password(password: str, salt: Optional[str] = None, fast_bulk: bool = False) -> Tuple[str, str]:
    if not salt:
        salt = ("f$" + secrets.token_hex(14)) if fast_bulk else secrets.token_hex(16)
    iters = 2_000 if str(salt).startswith("f$") else 100_000
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iters).hex()
    return salt, digest


def make_qr_sig(nomor_ajuan: str) -> str:
    secret = "FITK-UINJKT-LOCAL-SECRET-2026"
    return hashlib.sha256(f"{nomor_ajuan}|{secret}".encode("utf-8")).hexdigest()[:12]


def _col_to_idx(ref: str) -> str:
    return "".join(ch for ch in ref if ch.isalpha())


def read_xlsx_sheet_rows(xlsx_path: str, sheet_name: Optional[str] = None) -> List[Dict[str, str]]:
    """Lightweight stdlib XLSX sheet reader returning list of dicts keyed by column letters."""
    if not os.path.exists(xlsx_path):
        return []
    with zipfile.ZipFile(xlsx_path, "r") as z:
        names = set(z.namelist())
        shared: List[str] = []
        if "xl/sharedStrings.xml" in names:
            with z.open("xl/sharedStrings.xml") as f:
                for event, elem in ET.iterparse(f, events=("end",)):
                    if elem.tag == f"{{{NS_S}}}si":
                        shared.append("".join(t.text or "" for t in elem.iter(f"{{{NS_S}}}t")))
                        elem.clear()

        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rel_map = {r.attrib.get("Id"): r.attrib.get("Target") for r in rels}

        target = None
        for sh in wb.findall(f".//{{{NS_S}}}sheet"):
            sname = sh.attrib.get("name", "")
            if sheet_name is None or sname == sheet_name:
                rid = sh.attrib.get(f"{{{NS_R}}}id")
                t = rel_map.get(rid, "")
                target = t if t.startswith("xl/") else "xl/" + t.lstrip("/")
                break
        if not target or target not in names:
            return []

        rows_out: List[Dict[str, str]] = []
        with z.open(target) as sf:
            for event, elem in ET.iterparse(sf, events=("end",)):
                if elem.tag == f"{{{NS_S}}}row":
                    r_vals: Dict[str, str] = {}
                    for c in elem.findall(f"{{{NS_S}}}c"):
                        ref = c.attrib.get("r", "")
                        col = _col_to_idx(ref)
                        ctype = c.attrib.get("t", "")
                        v_el = c.find(f"{{{NS_S}}}v")
                        is_el = c.find(f"{{{NS_S}}}is")
                        val = None
                        if ctype == "s" and v_el is not None and v_el.text is not None:
                            idx = int(v_el.text)
                            val = shared[idx] if idx < len(shared) else ""
                        elif ctype == "inlineStr" and is_el is not None:
                            val = "".join(t.text or "" for t in is_el.iter(f"{{{NS_S}}}t"))
                        elif v_el is not None and v_el.text is not None:
                            val = v_el.text
                        if val is not None:
                            r_vals[col] = val
                    if r_vals:
                        rows_out.append(r_vals)
                    elem.clear()
        return rows_out


def create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        PRAGMA journal_mode=WAL;
        PRAGMA foreign_keys=ON;

        CREATE TABLE IF NOT EXISTS roles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role_code TEXT UNIQUE NOT NULL,
            role_name TEXT NOT NULL,
            description TEXT DEFAULT '',
            permissions_json TEXT DEFAULT '[]',
            allowed_letter_codes_json TEXT DEFAULT '[]',
            is_system INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nim_nip TEXT DEFAULT '',
            nama_lengkap TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_salt TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            no_hp TEXT DEFAULT '',
            prodi_id INTEGER,
            role_code TEXT NOT NULL DEFAULT 'USER',
            status TEXT NOT NULL DEFAULT 'ACTIVE',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            expires_at REAL NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS password_reset_tokens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            token_hash TEXT NOT NULL,
            raw_token TEXT NOT NULL,
            expires_at REAL NOT NULL,
            used_at TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS master_kaprodi (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nama_kaprodi TEXT NOT NULL,
            nip_nrp TEXT NOT NULL,
            tugas_tambahan TEXT DEFAULT '',
            email TEXT DEFAULT '',
            status TEXT DEFAULT 'Aktif'
        );

        CREATE TABLE IF NOT EXISTS master_prodi (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            jenjang TEXT NOT NULL,
            nama_prodi TEXT NOT NULL,
            singkatan TEXT DEFAULT '',
            nama_lengkap_upper TEXT NOT NULL,
            kaprodi_id INTEGER,
            verifier_user_id INTEGER,
            status TEXT DEFAULT 'Aktif'
        );

        CREATE TABLE IF NOT EXISTS master_dosen (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nama_pegawai TEXT NOT NULL,
            status TEXT DEFAULT 'Aktif',
            kategori TEXT DEFAULT '',
            jenis_kepegawaian TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS master_pejabat (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kode TEXT UNIQUE NOT NULL,
            a_n TEXT DEFAULT '',
            jabatan TEXT NOT NULL,
            nama_pejabat TEXT NOT NULL,
            nip TEXT NOT NULL,
            pangkat_gol TEXT DEFAULT '',
            ttd_asset TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS master_wilayah (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            id_prov TEXT,
            nama_prov TEXT NOT NULL,
            id_kab TEXT,
            nama_kab TEXT NOT NULL,
            id_kec TEXT,
            nama_kec TEXT NOT NULL,
            id_kel TEXT,
            nama_kel TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_wil_prov ON master_wilayah(nama_prov);
        CREATE INDEX IF NOT EXISTS idx_wil_kab ON master_wilayah(nama_prov, nama_kab);
        CREATE INDEX IF NOT EXISTS idx_wil_kec ON master_wilayah(nama_prov, nama_kab, nama_kec);

        CREATE TABLE IF NOT EXISTS custom_masters (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            master_code TEXT UNIQUE NOT NULL,
            master_name TEXT NOT NULL,
            description TEXT DEFAULT '',
            columns_json TEXT DEFAULT '["Nama"]',
            is_system INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS custom_master_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            master_id INTEGER NOT NULL,
            data_json TEXT NOT NULL,
            is_active INTEGER DEFAULT 1,
            sort_order INTEGER DEFAULT 0,
            FOREIGN KEY(master_id) REFERENCES custom_masters(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS letter_types (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kode TEXT UNIQUE NOT NULL,
            nama_surat TEXT NOT NULL,
            kategori TEXT DEFAULT 'Umum',
            deskripsi TEXT DEFAULT '',
            status TEXT DEFAULT 'Aktif',
            requires_validation INTEGER DEFAULT 1,
            verifier_type TEXT DEFAULT 'AKADEMIK', -- NONE | AKADEMIK | PRODI
            nomor_ajuan_pattern TEXT DEFAULT '{{KODE}}-{{NIM}}-{{SEQ}}',
            nomor_surat_pattern TEXT DEFAULT 'B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}',
            theme_color_hex TEXT DEFAULT '#1d4ed8',
            accent_style TEXT DEFAULT 'RIBBON', -- RIBBON | CLASSIC
            signature_mode TEXT DEFAULT 'TTD_STEMPEL', -- QR_ONLY | TTD_STEMPEL
            pejabat_kode TEXT DEFAULT 'KABAG_TU', -- KABAG_TU | WD1 | WD3 | KAPRODI
            layout_type TEXT DEFAULT 'SURAT_KETERANGAN', -- SURAT_KETERANGAN | SURAT_PENGANTAR
            template_source_type TEXT DEFAULT 'UPLOAD', -- UPLOAD | LINK
            template_link TEXT DEFAULT '',
            template_doc_name TEXT DEFAULT '',
            template_body_json TEXT DEFAULT '{}',
            folder_besar TEXT DEFAULT '_FOLDER_BESAR_SURAT',
            subfolder_pattern TEXT DEFAULT '{{NOMOR_AJUAN}} - {{NAMA}}',
            validity_days INTEGER DEFAULT 0,
            email_subject_approved TEXT DEFAULT '',
            email_body_approved TEXT DEFAULT '',
            email_subject_revision TEXT DEFAULT '',
            email_body_revision TEXT DEFAULT '',
            email_subject_rejected TEXT DEFAULT '',
            email_body_rejected TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS form_fields (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            letter_id INTEGER NOT NULL,
            order_no INTEGER NOT NULL,
            label TEXT NOT NULL,
            placeholder_key TEXT NOT NULL,
            category TEXT NOT NULL, -- TEXT | UPLOAD | COLUMN_GROUP
            sub_type TEXT DEFAULT 'SHORT_TEXT', -- SHORT_TEXT | LONG_TEXT | DROPDOWN | RADIO | CHECKBOX | CASCADE
            text_case TEXT DEFAULT 'NONE', -- NONE | UPPER | LOWER | TITLE
            is_number_only INTEGER DEFAULT 0,
            min_digit INTEGER,
            max_digit INTEGER,
            input_format TEXT DEFAULT 'PLAIN', -- PLAIN | EMAIL | PHONE | DATE | DECIMAL
            is_required INTEGER DEFAULT 1,
            error_message TEXT DEFAULT 'Wajib diisi',
            input_placeholder TEXT DEFAULT '',
            options_source TEXT DEFAULT 'CUSTOM', -- MASTER | CUSTOM
            master_code TEXT DEFAULT '',
            cascade_parent_key TEXT DEFAULT '',
            allow_other INTEGER DEFAULT 0,
            custom_options_json TEXT DEFAULT '[]',
            allowed_extensions TEXT DEFAULT 'pdf,png,jpg,jpeg',
            max_file_size_mb REAL DEFAULT 2.0,
            file_prefix TEXT DEFAULT 'FILE',
            prefill_key TEXT DEFAULT '',
            status TEXT DEFAULT 'Aktif',
            FOREIGN KEY(letter_id) REFERENCES letter_types(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS form_table_columns (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            field_id INTEGER NOT NULL,
            letter_id INTEGER NOT NULL,
            order_no INTEGER NOT NULL,
            col_header TEXT NOT NULL,
            sub_type TEXT DEFAULT 'SHORT_TEXT',
            text_case TEXT DEFAULT 'NONE',
            is_number_only INTEGER DEFAULT 0,
            min_digit INTEGER,
            max_digit INTEGER,
            options_source TEXT DEFAULT 'CUSTOM',
            master_code TEXT DEFAULT '',
            cascade_parent_col_header TEXT DEFAULT '',
            allow_other INTEGER DEFAULT 0,
            custom_options_json TEXT DEFAULT '[]',
            input_format TEXT DEFAULT 'PLAIN',
            is_required INTEGER DEFAULT 1,
            FOREIGN KEY(field_id) REFERENCES form_fields(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS nomor_induk_surat (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nomor_urut INTEGER NOT NULL,
            nomor_surat_resmi TEXT NOT NULL,
            nomor_ajuan TEXT NOT NULL,
            letter_code TEXT NOT NULL,
            jenis_surat TEXT NOT NULL,
            nama_pemohon TEXT NOT NULL,
            judul_surat TEXT NOT NULL,
            issued_at TEXT NOT NULL,
            status TEXT DEFAULT 'Surat Terbit',
            view_url TEXT DEFAULT '',
            pdf_rel_path TEXT DEFAULT '',
            subfolder_rel_path TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS submissions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nomor_ajuan TEXT UNIQUE NOT NULL,
            letter_id INTEGER NOT NULL,
            letter_code TEXT NOT NULL,
            user_id INTEGER,
            email_pemohon TEXT NOT NULL,
            nama_pemohon TEXT NOT NULL,
            nim_pemohon TEXT DEFAULT '',
            prodi_id INTEGER,
            prodi_nama TEXT DEFAULT '',
            jenjang TEXT DEFAULT '',
            verifier_type TEXT DEFAULT 'AKADEMIK',
            assigned_prodi_id INTEGER,
            status_verifikasi TEXT DEFAULT 'Menunggu Verifikasi',
            status_surat TEXT DEFAULT 'Menunggu Verifikasi',
            catatan TEXT DEFAULT '',
            verified_by TEXT DEFAULT '',
            verified_at TEXT DEFAULT '',
            nomor_induk INTEGER,
            nomor_surat_resmi TEXT DEFAULT '',
            tanggal_surat TEXT DEFAULT '',
            bulan TEXT DEFAULT '',
            tahun TEXT DEFAULT '',
            subfolder_rel_path TEXT DEFAULT '',
            pdf_rel_path TEXT DEFAULT '',
            qr_sig TEXT NOT NULL,
            payload_json TEXT NOT NULL DEFAULT '{}',
            table_rows_json TEXT NOT NULL DEFAULT '[]',
            files_json TEXT NOT NULL DEFAULT '[]',
            revision_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS email_outbox (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            recipient_email TEXT NOT NULL,
            subject TEXT NOT NULL,
            body_text TEXT NOT NULL,
            trigger_type TEXT NOT NULL,
            related_nomor_ajuan TEXT DEFAULT '',
            status TEXT DEFAULT 'SENT_LOCAL',
            sent_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_email TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            action TEXT NOT NULL,
            target TEXT DEFAULT '',
            detail TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
        CREATE INDEX IF NOT EXISTS idx_users_nim ON users(nim_nip);
        CREATE INDEX IF NOT EXISTS idx_users_role_prodi_status ON users(role_code, prodi_id, status);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sub_user ON submissions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sub_status ON submissions(status_surat, verifier_type, assigned_prodi_id);
        CREATE INDEX IF NOT EXISTS idx_nomor_induk_urut ON nomor_induk_surat(nomor_urut);
        CREATE INDEX IF NOT EXISTS idx_nomor_induk_ajuan ON nomor_induk_surat(nomor_ajuan);
        """
    )
    cols_ftc = {r[1] for r in conn.execute("PRAGMA table_info(form_table_columns)").fetchall()}
    if cols_ftc and "input_format" not in cols_ftc:
        conn.execute("ALTER TABLE form_table_columns ADD COLUMN input_format TEXT DEFAULT 'PLAIN'")

    # Migrate nomor_induk_surat away from strict UNIQUE(nomor_urut) so yearly resets work cleanly
    nis_sql_row = conn.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='nomor_induk_surat'").fetchone()
    if nis_sql_row and "UNIQUE" in str(nis_sql_row[0]).upper():
        conn.executescript(
            """
            ALTER TABLE nomor_induk_surat RENAME TO nomor_induk_surat_old;
            CREATE TABLE nomor_induk_surat (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nomor_urut INTEGER NOT NULL,
                nomor_surat_resmi TEXT NOT NULL,
                nomor_ajuan TEXT NOT NULL,
                letter_code TEXT NOT NULL,
                jenis_surat TEXT NOT NULL,
                nama_pemohon TEXT NOT NULL,
                judul_surat TEXT NOT NULL,
                issued_at TEXT NOT NULL,
                status TEXT DEFAULT 'Surat Terbit',
                view_url TEXT DEFAULT '',
                pdf_rel_path TEXT DEFAULT '',
                subfolder_rel_path TEXT DEFAULT ''
            );
            INSERT INTO nomor_induk_surat (
                id, nomor_urut, nomor_surat_resmi, nomor_ajuan, letter_code, jenis_surat,
                nama_pemohon, judul_surat, issued_at, status, view_url, pdf_rel_path, subfolder_rel_path
            )
            SELECT id, nomor_urut, nomor_surat_resmi, nomor_ajuan, letter_code, jenis_surat,
                   nama_pemohon, judul_surat, issued_at, status, view_url, pdf_rel_path, subfolder_rel_path
            FROM nomor_induk_surat_old;
            DROP TABLE nomor_induk_surat_old;
            CREATE INDEX IF NOT EXISTS idx_nomor_induk_urut ON nomor_induk_surat(nomor_urut);
            CREATE INDEX IF NOT EXISTS idx_nomor_induk_ajuan ON nomor_induk_surat(nomor_ajuan);
            """
        )

    ensure_runtime_defaults(conn)


def ensure_runtime_defaults(conn: sqlite3.Connection) -> None:
    now = _now_str()
    conn.execute(
        "INSERT OR IGNORE INTO roles (role_code, role_name, description, permissions_json, allowed_letter_codes_json, is_system) VALUES (?,?,?,?,?,1)",
        (
            "DOSEN",
            "Dosen / Verifikator",
            "Dosen FITK yang berperan sebagai Verifikator pengajuan surat sesuai Prodi binaan atau Fakultas.",
            '["verify_akademik","verify_prodi","tracking","view_surat"]',
            '["*"]',
        ),
    )
    conn.execute(
        "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?,?,?)",
        ("portal_base_url", "https://surat-mahasiswa-fitk.pages.dev", now),
    )
    has_last = conn.execute("SELECT value FROM app_settings WHERE key='nomor_induk_last'").fetchone()
    if not has_last:
        row_max = conn.execute("SELECT COALESCE(MAX(nomor_urut), 227) FROM nomor_induk_surat").fetchone()
        conn.execute(
            "INSERT INTO app_settings (key, value, updated_at) VALUES (?,?,?)",
            ("nomor_induk_last", str(int(row_max[0])), now),
        )


def _now_str() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _extract_short_code(name: str) -> str:
    if "(" in name and ")" in name:
        return name.split("(")[-1].split(")")[0].strip()
    return ""


def _title_clean(name: str) -> str:
    if "(" in name:
        name = name.split("(")[0].strip()
    return name.title().replace("Dan", "dan")


def seed_all(force_reset: bool = False) -> Dict[str, Any]:
    os.makedirs(DATA_DIR, exist_ok=True)
    if force_reset:
        import shutil
        stale_dir = os.path.join(DRIVE_ROOT, "_FOLDER_BESAR_SURAT")
        if os.path.exists(stale_dir):
            shutil.rmtree(stale_dir, ignore_errors=True)
        arsip_dir = os.path.join(DRIVE_ROOT, FOLDER_BESAR_DEFAULT)
        if os.path.exists(arsip_dir):
            shutil.rmtree(arsip_dir, ignore_errors=True)
    os.makedirs(os.path.join(DRIVE_ROOT, FOLDER_BESAR_DEFAULT), exist_ok=True)
    os.makedirs(os.path.join(DRIVE_ROOT, "_STAGING"), exist_ok=True)

    if force_reset and os.path.exists(DB_PATH):
        os.remove(DB_PATH)

    already_exists = os.path.exists(DB_PATH)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    create_schema(conn)

    cur = conn.cursor()
    existing_users = cur.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    if existing_users > 0 and not force_reset:
        ensure_runtime_defaults(conn)
        conn.commit()
        stats = {
            "status": "already_seeded",
            "users": existing_users,
            "prodi": cur.execute("SELECT COUNT(*) FROM master_prodi").fetchone()[0],
            "wilayah": cur.execute("SELECT COUNT(*) FROM master_wilayah").fetchone()[0],
            "letter_types": cur.execute("SELECT COUNT(*) FROM letter_types").fetchone()[0],
            "submissions": cur.execute("SELECT COUNT(*) FROM submissions").fetchone()[0],
        }
        conn.close()
        return stats

    now = _now_str()

    # 1. Seed Roles
    roles_data = [
        ("SUPERADMIN", "Superadmin FITK", "Akses penuh seluruh modul admin, verifikator, database, form builder, dan user.", '["all"]', '["*"]', 1),
        ("VERIFIER_AKADEMIK", "Verifikator Akademik / TU", "Memverifikasi ajuan surat tingkat fakultas & verifikasi pendaftar mahasiswa baru.", '["verify_akademik","verify_users","tracking","view_surat"]', '["*"]', 1),
        ("VERIFIER_PRODI", "Verifikator Prodi (Kaprodi/Admin Prodi)", "Memverifikasi ajuan surat tingkat Program Studi sesuai Prodi binaan.", '["verify_prodi","tracking","view_surat"]', '["*"]', 1),
        ("DOSEN", "Dosen / Verifikator", "Dosen FITK yang berperan sebagai Verifikator pengajuan surat sesuai Prodi binaan atau Fakultas.", '["verify_akademik","verify_prodi","tracking","view_surat"]', '["*"]', 1),
        ("USER", "Pengguna Umum (Mahasiswa/Civitas)", "Mengajukan surat, merevisi ajuan, melacak progres, dan mengunduh PDF.", '["submit_letter","tracking","view_surat"]', '["*"]', 1),
    ]
    cur.executemany(
        "INSERT INTO roles (role_code, role_name, description, permissions_json, allowed_letter_codes_json, is_system) VALUES (?,?,?,?,?,?)",
        roles_data,
    )

    # 2. Seed Master Kaprodi from SURAT BIMBINGAN xlsx
    sb_xlsx = os.path.join(WORKSPACE_DIR, "FITK - SURAT BIMBINGAN", "SURAT BIMBINGAN SKRIPSI_TESIS_DISERTASI_TUGAS AKHIR.xlsx")
    kaprodi_rows = read_xlsx_sheet_rows(sb_xlsx, "Master Kaprodi")
    kaprodi_map: Dict[str, int] = {}
    for r in kaprodi_rows[1:]:
        nama = r.get("B", "").strip()
        nip = r.get("C", "").strip()
        tugas = r.get("D", "").strip()
        if not nama:
            continue
        email_slug = nama.lower().split(",")[0].replace("prof.", "").replace("dr.", "").strip().replace(" ", ".").replace("'", "")
        email_k = f"{email_slug[:24]}@fitk.uinjkt.ac.id"
        cur.execute(
            "INSERT INTO master_kaprodi (nama_kaprodi, nip_nrp, tugas_tambahan, email, status) VALUES (?,?,?,?,?)",
            (nama, nip, tugas, email_k, "Aktif"),
        )
        kaprodi_map[tugas.lower()] = cur.lastrowid

    # 3. Seed Master Prodi from Master Program Studi.xlsx
    prodi_xlsx = os.path.join(WORKSPACE_DIR, "Master Program Studi.xlsx")
    prodi_rows = read_xlsx_sheet_rows(prodi_xlsx)

    def match_kaprodi(jenjang: str, nama_prodi_upper: str) -> Optional[int]:
        clean = nama_prodi_upper.split("(")[0].strip().lower()
        clean = clean.replace("pendidikan/tadris", "pendidikan").replace("  ", " ")
        if jenjang == "S3" and "agama islam" in clean:
            key_check = "doktor pendidikan agama islam"
        elif jenjang == "S2":
            key_check = clean.replace("magister ", "magister ")
        else:
            key_check = clean
        for t_lower, kid in kaprodi_map.items():
            t_norm = t_lower.replace("  ", " ")
            if jenjang == "S2" and "magister" in t_norm:
                core = key_check.replace("magister ", "")
                if core in t_norm:
                    return kid
            elif jenjang == "S3" and "doktor" in t_norm:
                return kid
            elif jenjang == "Profesi" and "profesi guru" in t_norm:
                return kid
            elif jenjang == "S1" and "ketua program studi" in t_norm and key_check in t_norm:
                return kid
        return None

    prodi_id_by_code: Dict[str, int] = {}
    for r in prodi_rows[1:]:
        jenjang = r.get("B", "").strip()
        nama_upper = r.get("C", "").strip()
        if not nama_upper:
            continue
        singkatan = _extract_short_code(nama_upper)
        nama_clean = _title_clean(nama_upper)
        kid = match_kaprodi(jenjang, nama_upper)
        cur.execute(
            "INSERT INTO master_prodi (jenjang, nama_prodi, singkatan, nama_lengkap_upper, kaprodi_id, status) VALUES (?,?,?,?,?,?)",
            (jenjang, nama_clean, singkatan, nama_upper, kid, "Aktif"),
        )
        prodi_id_by_code[singkatan] = cur.lastrowid

    # 4. Seed Initial Superadmin Account ONLY (zero demo accounts)
    seed_users = [
        ("198801012015031001", "Superadmin Tata Usaha FITK", "admin@fitk.uinjkt.ac.id", "admin123", "081200000001", None, "SUPERADMIN"),
    ]
    user_ids: Dict[str, int] = {}
    for nim_nip, nama, email, pwd, hp, pid, role in seed_users:
        salt, h = hash_password(pwd)
        cur.execute(
            "INSERT INTO users (nim_nip, nama_lengkap, email, password_salt, password_hash, no_hp, prodi_id, role_code, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (nim_nip, nama, email, salt, h, hp, pid, role, "ACTIVE", now),
        )
        user_ids[email] = cur.lastrowid

    # 5. Seed Master Dosen
    dosen_rows = read_xlsx_sheet_rows(sb_xlsx, "Master Dosen")
    dosen_batch = []
    for r in dosen_rows[1:]:
        nm = r.get("B", "").strip()
        if nm:
            dosen_batch.append((nm, r.get("C", "Aktif").strip(), r.get("D", "").strip(), r.get("E", "").strip()))
    cur.executemany(
        "INSERT INTO master_dosen (nama_pegawai, status, kategori, jenis_kepegawaian) VALUES (?,?,?,?)",
        dosen_batch,
    )

    # 6. Seed Master Pejabat Penandatangan (sesuai dokumen template)
    pejabat_seed = [
        ("KABAG_TU", "a.n. Dekan", "Kabag TU FITK", "Imam Thobroni, S.E.", "19730605199803 1 001", "", "ttd_kabag_tu.png"),
        ("WD1", "a.n. Dekan", "Wakil Dekan Bidang Akademik", "Dr. Yanti Herlanti, M.Pd.", "19710119 200801 2 010", "", "ttd_wd1.png"),
        ("WD3", "a.n. Dekan", "Wakil Dekan Bidang Kemahasiswaan, Alumni dan Kerjasama", "Salamah Agung, M.A., Ph.D.", "19790624 200604 2 002", "Pembina TK. IV/a", "ttd_wd3.png"),
    ]
    cur.executemany(
        "INSERT INTO master_pejabat (kode, a_n, jabatan, nama_pejabat, nip, pangkat_gol, ttd_asset) VALUES (?,?,?,?,?,?,?)",
        pejabat_seed,
    )

    # 7. Seed Master Wilayah (all 83,762 rows from Master Wilayah.xlsx)
    wil_xlsx = os.path.join(WORKSPACE_DIR, "Master Wilayah.xlsx")
    wil_rows = read_xlsx_sheet_rows(wil_xlsx)
    wil_batch = []
    for r in wil_rows[1:]:
        prov = r.get("B", "").strip()
        kab = r.get("D", "").strip()
        kec = r.get("F", "").strip()
        kel = r.get("H", "").strip()
        if prov and kab and kec and kel:
            wil_batch.append((r.get("A", ""), prov, r.get("C", ""), kab, r.get("E", ""), kec, r.get("G", ""), kel))
    cur.executemany(
        "INSERT INTO master_wilayah (id_prov, nama_prov, id_kab, nama_kab, id_kec, nama_kec, id_kel, nama_kel) VALUES (?,?,?,?,?,?,?,?)",
        wil_batch,
    )

    # 8. Seed Custom Masters (System + Editable Custom Masters)
    custom_masters_def = [
        ("MASTER_PRODI", "Master Program Studi (FITK)", "Daftar 18 Jenjang & Prodi FITK UIN Jakarta", '["Jenjang","Program Studi","Singkatan"]', 1),
        ("MASTER_KAPRODI", "Master Ketua Program Studi", "Daftar Kaprodi & NIP/NRP FITK", '["Nama Kaprodi","NIP / NRP","Tugas Tambahan"]', 1),
        ("MASTER_DOSEN", "Master Dosen FITK", "Daftar 199 Dosen & Pegawai FITK", '["Nama Pegawai","Status","Kategori"]', 1),
        ("MASTER_WILAYAH", "Master Wilayah Indonesia", "83.762 Provinsi, Kab/Kota, Kecamatan, Kelurahan", '["Provinsi","Kab/Kota","Kecamatan","Kelurahan"]', 1),
        ("MASTER_SEMESTER", "Master Semester", "Semester 1 (Satu) s.d. 14 (Empat Belas)", '["Semester"]', 0),
        ("MASTER_ORGANISASI", "Master Organisasi Mahasiswa FITK", "Daftar HMPS, DEMA, SEMA & UKM FITK", '["Nama Organisasi","Tingkat"]', 0),
        ("MASTER_BIMBINGAN", "Master Jenis Bimbingan / Penelitian", "Skripsi, Tesis, Disertasi, Penelitian beserta lampiran", '["Jenis","Lampiran Default"]', 0),
        ("MASTER_TAHUN_AKADEMIK", "Master Tahun Akademik", "Pilihan Tahun Akademik Aktif", '["Tahun Akademik"]', 0),
        ("MASTER_PREDIKAT", "Master Predikat Kelulusan", "Predikat Yudisium Kelulusan", '["Predikat"]', 0),
        ("MASTER_JABATAN_KELOMPOK", "Master Jabatan Kelompok", "Peran anggota dalam surat penelitian kelompok", '["Jabatan"]', 0),
    ]
    cm_ids: Dict[str, int] = {}
    for code, name, desc, cols, is_sys in custom_masters_def:
        cur.execute(
            "INSERT INTO custom_masters (master_code, master_name, description, columns_json, is_system, created_at) VALUES (?,?,?,?,?,?)",
            (code, name, desc, cols, is_sys, now),
        )
        cm_ids[code] = cur.lastrowid

    semesters = [
        "1 (Satu)", "2 (Dua)", "3 (Tiga)", "4 (Empat)", "5 (Lima)", "6 (Enam)", "7 (Tujuh)",
        "8 (Delapan)", "9 (Sembilan)", "10 (Sepuluh)", "11 (Sebelas)", "12 (Dua Belas)", "13 (Tiga Belas)", "14 (Empat Belas)"
    ]
    for i, s in enumerate(semesters, 1):
        cur.execute("INSERT INTO custom_master_items (master_id, data_json, is_active, sort_order) VALUES (?,?,1,?)",
                    (cm_ids["MASTER_SEMESTER"], json.dumps({"Semester": s}), i))

    orgs = [
        ("DEMA FITK UIN Jakarta", "Fakultas"), ("SEMA FITK UIN Jakarta", "Fakultas"),
        ("Himpunan Mahasiswa PAI (HMPS PAI)", "Prodi"), ("Himpunan Mahasiswa PBA (HMPS PBA)", "Prodi"),
        ("Himpunan Mahasiswa PBI (HMPS PBI)", "Prodi"), ("Himpunan Mahasiswa PMAT (HMPS PMAT)", "Prodi"),
        ("Himpunan Mahasiswa PBIO (HMPS PBIO)", "Prodi"), ("Himpunan Mahasiswa PKIM (HMPS PKIM)", "Prodi"),
        ("Himpunan Mahasiswa PFIS (HMPS PFIS)", "Prodi"), ("Himpunan Mahasiswa MP (HMPS MP)", "Prodi"),
        ("Himpunan Mahasiswa PBSI (HMPS PBSI)", "Prodi"), ("Himpunan Mahasiswa PIPS (HMPS PIPS)", "Prodi"),
        ("Himpunan Mahasiswa PGMI", "Prodi"), ("Himpunan Mahasiswa PIAUD (HMPS PIAUD)", "Prodi"),
    ]
    for i, (nm, lv) in enumerate(orgs, 1):
        cur.execute("INSERT INTO custom_master_items (master_id, data_json, is_active, sort_order) VALUES (?,?,1,?)",
                    (cm_ids["MASTER_ORGANISASI"], json.dumps({"Nama Organisasi": nm, "Tingkat": lv}), i))

    bimb = [("Skripsi", "1 Lembar"), ("Tesis", "1 Bendel"), ("Disertasi", "1 Bendel"), ("Penelitian", "1 Lembar")]
    for i, (jn, lp) in enumerate(bimb, 1):
        cur.execute("INSERT INTO custom_master_items (master_id, data_json, is_active, sort_order) VALUES (?,?,1,?)",
                    (cm_ids["MASTER_BIMBINGAN"], json.dumps({"Jenis": jn, "Lampiran Default": lp}), i))

    for i, ta in enumerate(["2025/2026", "2026/2027", "2027/2028"], 1):
        cur.execute("INSERT INTO custom_master_items (master_id, data_json, is_active, sort_order) VALUES (?,?,1,?)",
                    (cm_ids["MASTER_TAHUN_AKADEMIK"], json.dumps({"Tahun Akademik": ta}), i))

    for i, pr in enumerate(["Cumlaude", "Sangat Memuaskan", "Memuaskan"], 1):
        cur.execute("INSERT INTO custom_master_items (master_id, data_json, is_active, sort_order) VALUES (?,?,1,?)",
                    (cm_ids["MASTER_PREDIKAT"], json.dumps({"Predikat": pr}), i))

    for i, jb in enumerate(["Ketua Kelompok", "Anggota Kelompok"], 1):
        cur.execute("INSERT INTO custom_master_items (master_id, data_json, is_active, sort_order) VALUES (?,?,1,?)",
                    (cm_ids["MASTER_JABATAN_KELOMPOK"], json.dumps({"Jabatan": jb}), i))

    # 9. Seed Historical Nomor Induk Surat Baseline ONLY (zero demo letters, zero demo submissions)
    induk_xlsx = os.path.join(WORKSPACE_DIR, "0 - Nomor Induk Surat & Validator Surat.xlsx")
    induk_rows = read_xlsx_sheet_rows(induk_xlsx, "Nomor Induk Surat")
    for r in induk_rows[2:]:  # skip header + baseline 202
        n_urut_raw = r.get("B", "").strip()
        if not n_urut_raw:
            continue
        try:
            n_urut = int(float(n_urut_raw))
        except Exception:
            continue
        no_ajuan = r.get("C", "").strip()
        jenis = r.get("D", "").strip()
        pemohon = r.get("E", "").strip()
        judul = r.get("F", "").strip()
        l_code = no_ajuan.split("-")[0].strip() if "-" in no_ajuan else "SURAT"
        if l_code.startswith("SIP"):
            l_code = "SIP-Kelompok" if "Kelompok" in no_ajuan else "SIP-Individu"
        nomor_resmi = f"B-{n_urut}/F1/KM.01.3/IX/2026"
        cur.execute(
            """INSERT OR IGNORE INTO nomor_induk_surat (
                nomor_urut, nomor_surat_resmi, nomor_ajuan, letter_code, jenis_surat,
                nama_pemohon, judul_surat, issued_at, status
            ) VALUES (?,?,?,?,?,?,?,?,?)""",
            (n_urut, nomor_resmi, no_ajuan, l_code, jenis, pemohon, judul, now, r.get("H", "Surat Terbit")),
        )

    # 10. Fallback: if Excel files were not cloned, hydrate Custom Database from seed_exports JSON
    seed_json = os.path.join(WORKSPACE_DIR, "google_apps_script", "seed_exports", "custom_database_seed.json")
    wil_json = os.path.join(WORKSPACE_DIR, "google_apps_script", "seed_exports", "wilayah_tree_seed.json")
    if cur.execute("SELECT COUNT(*) FROM master_prodi").fetchone()[0] == 0 and os.path.exists(seed_json):
        with open(seed_json, "r", encoding="utf-8") as sf:
            sb = json.load(sf)
        for krow in sb.get("master_kaprodi", []):
            cur.execute(
                "INSERT INTO master_kaprodi (id, nama_kaprodi, nip_nrp, tugas_tambahan, email, status) VALUES (?,?,?,?,?,?)",
                (krow["id"], krow["nama_kaprodi"], krow["nip_nrp"], krow["tugas_tambahan"], krow["email"], krow["status"]),
            )
        for prow in sb.get("master_prodi", []):
            cur.execute(
                "INSERT INTO master_prodi (id, jenjang, nama_prodi, singkatan, nama_lengkap_upper, kaprodi_id, verifier_user_id, status) VALUES (?,?,?,?,?,?,?,?)",
                (prow["id"], prow["jenjang"], prow["nama_prodi"], prow["singkatan"], prow["nama_lengkap_upper"], prow["kaprodi_id"], prow.get("verifier_user_id"), prow["status"]),
            )
        cur.executemany(
            "INSERT INTO master_dosen (nama_pegawai, status, kategori, jenis_kepegawaian) VALUES (?,?,?,?)",
            [(d["nama_pegawai"], d["status"], d["kategori"], d["jenis_kepegawaian"]) for d in sb.get("master_dosen", [])],
        )
        cur.executemany(
            "INSERT OR IGNORE INTO nomor_induk_surat (nomor_urut, nomor_surat_resmi, nomor_ajuan, letter_code, jenis_surat, nama_pemohon, judul_surat, issued_at, status) VALUES (?,?,?,?,?,?,?,?,?)",
            [(n["nomor_urut"], n["nomor_surat_resmi"], n["nomor_ajuan"], n["letter_code"], n["jenis_surat"], n["nama_pemohon"], n["judul_surat"], n["issued_at"], n["status"]) for n in sb.get("nomor_induk_surat", [])],
        )
    ensure_runtime_defaults(conn)
    if cur.execute("SELECT COUNT(*) FROM master_wilayah").fetchone()[0] == 0 and os.path.exists(wil_json):
        with open(wil_json, "r", encoding="utf-8") as wf:
            wt = json.load(wf)
        w_batch = []
        for prov, kabs in wt.items():
            for kab, kecs in kabs.items():
                for kec, kels in kecs.items():
                    for kel in kels:
                        w_batch.append(("", prov, "", kab, "", kec, "", kel))
        cur.executemany(
            "INSERT INTO master_wilayah (id_prov, nama_prov, id_kab, nama_kab, id_kec, nama_kec, id_kel, nama_kel) VALUES (?,?,?,?,?,?,?,?)",
            w_batch,
        )

    conn.commit()
    stats = {
        "status": "seeded_fresh",
        "users": cur.execute("SELECT COUNT(*) FROM users").fetchone()[0],
        "prodi": cur.execute("SELECT COUNT(*) FROM master_prodi").fetchone()[0],
        "kaprodi": cur.execute("SELECT COUNT(*) FROM master_kaprodi").fetchone()[0],
        "dosen": cur.execute("SELECT COUNT(*) FROM master_dosen").fetchone()[0],
        "wilayah": cur.execute("SELECT COUNT(*) FROM master_wilayah").fetchone()[0],
        "letter_types": cur.execute("SELECT COUNT(*) FROM letter_types").fetchone()[0],
        "nomor_induk": cur.execute("SELECT COUNT(*) FROM nomor_induk_surat").fetchone()[0],
        "submissions": cur.execute("SELECT COUNT(*) FROM submissions").fetchone()[0],
    }
    conn.close()
    return stats


if __name__ == "__main__":
    print(json.dumps(seed_all(force_reset=True), indent=2))
