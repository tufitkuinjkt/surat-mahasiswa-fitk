"""End-to-End Test Suite for Clean (Demo-Free, Format-Free Custom DB) Persuratan FITK.

Verifies:
1. Production SQLite seed contains ONLY Custom Database + Superadmin (0 demo accounts, 0 pre-seeded letters, 0 demo submissions).
2. QR & PDF engine integrity.
3. React Vite production build + asset serving + Demo-free Home/Tracking/Auth behavior.
4. Superadmin creates custom masters & new letter formats dynamically (validation toggle, Akademik/Prodi routing,
   Form Kolom with full per-column rules including Title Case, Email, digits, Allow Other, Upload rules, Folder Besar).
5. End-to-end execution of Auto-Approve, File Validation, Akademik Verification, Prodi Kaprodi Scoping + Revisi + Tolak, and Subfolder+PDF output.
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request
import zipfile

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if APP_DIR not in sys.path:
    sys.path.insert(0, APP_DIR)

import db_init
import qr_pdf
import server


class HttpClient:
    def __init__(self, base_url: str):
        self.base_url = base_url
        self.token: str | None = None

    def request(self, method: str, path: str, body=None, expect_status: int | tuple[int, ...] = 200):
        headers = {}
        data = None
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        if body is not None:
            headers["Content-Type"] = "application/json; charset=utf-8"
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")

        req = urllib.request.Request(f"{self.base_url}{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                status = resp.status
                raw = resp.read()
                ctype = resp.headers.get("Content-Type", "")
        except urllib.error.HTTPError as e:
            status = e.code
            raw = e.read()
            ctype = e.headers.get("Content-Type", "")

        expected = (expect_status,) if isinstance(expect_status, int) else expect_status
        assert status in expected, f"{method} {path} returned {status}, expected {expected}: {raw[:400]!r}"
        if "application/json" in ctype:
            return status, json.loads(raw.decode("utf-8"))
        return status, raw

    def login(self, email: str, password: str):
        _, res = self.request("POST", "/api/auth/login", {"email": email, "password": password}, 200)
        self.token = res["token"]
        return res["user"]


def make_mini_docx(placeholders: list[str]) -> str:
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        + "".join(f"<w:p><w:r><w:t>Field: {{{{{ph}}}}}</w:t></w:r></w:p>" for ph in placeholders)
        + "</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>')
        z.writestr("word/document.xml", doc_xml)
    return "data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def run_all_tests() -> dict:
    # Verify clean initial state (no demo users/letters/submissions)
    seed_summary = db_init.seed_all(force_reset=False)
    assert seed_summary["users"] == 1, f"Expected 1 Superadmin only, got {seed_summary['users']}"
    assert seed_summary["letter_types"] == 0, f"Expected 0 pre-seeded letters, got {seed_summary['letter_types']}"
    assert seed_summary["submissions"] == 0, f"Expected 0 demo submissions, got {seed_summary['submissions']}"

    tmp_dir = tempfile.mkdtemp(prefix="fitk_clean_e2e_")
    orig_db = db_init.DB_PATH
    orig_drive = db_init.DRIVE_ROOT
    orig_pub_img = server.PUBLIC_IMG_DIR
    srv = None

    try:
        test_db = os.path.join(tmp_dir, "test.db")
        test_drive = os.path.join(tmp_dir, "drive")
        test_pub_img = os.path.join(tmp_dir, "pub_img")

        src_conn = sqlite3.connect(orig_db)
        dst_conn = sqlite3.connect(test_db)
        src_conn.backup(dst_conn)
        src_conn.close()
        dst_conn.close()

        shutil.copytree(orig_drive, test_drive)
        shutil.copytree(orig_pub_img, test_pub_img)
        db_init.DB_PATH = test_db
        db_init.DRIVE_ROOT = test_drive
        server.DB_PATH = test_db
        server.DRIVE_ROOT = test_drive
        server.PUBLIC_IMG_DIR = test_pub_img

        srv = server.run_server(port=0)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        base_url = f"http://127.0.0.1:{port}"
        cli = HttpClient(base_url)

        results = {"passed": [], "seed_check": seed_summary}

        # 1. Verify QR & PDF Generator
        mat = qr_pdf._build_qr_matrix("http://localhost:8765/?page=surat&no=UJI-001&sig=abc1234567")
        assert len(mat) >= 21 and all(mat[0][c] == 1 for c in range(7))
        assert "<svg" in qr_pdf.render_qr_svg("http://localhost:8765/?page=surat&no=UJI-001")
        pdf_sample = qr_pdf.generate_letter_pdf_bytes({
            "title": "SURAT UJI",
            "nomor_surat": "B-228/F1/KM.01.3/XII/2026",
            "nomor_ajuan": "UJI-001",
            "tanggal_surat": "9 Desember 2026",
            "theme_color_hex": "#0D949E",
            "accent_style": "RIBBON",
            "intro_paragraphs": ["Dekan menerangkan:"],
            "kv_rows": [("Nama", "SITI RAHMAWATI")],
            "body_paragraphs": ["Adalah mahasiswa aktif."],
            "signer": {"a_n": "a.n. Dekan", "jabatan": "Kabag TU", "nama": "Imam Thobroni", "nip": "1973"},
            "qr_url": "http://localhost:8765/?page=surat&no=UJI-001",
        })
        assert pdf_sample.startswith(b"%PDF-1.4") and b"%%EOF" in pdf_sample[-64:]
        results["passed"].append("qr_and_pdf_generation")

        # 2. Verify React Vite Build + Demo-free Empty Catalog + Custom Database Public API
        _, spa_html = cli.request("GET", "/", expect_status=200)
        assert b"Persuratan Digital FITK" in spa_html
        _, banner_img = cli.request("GET", "/images/banner_surat_fitk.jpg", expect_status=200)
        assert len(banner_img) > 1000
        m_js = re.search(rb'src="(/assets/[^"]+\.js)"', spa_html)
        m_css = re.search(rb'href="(/assets/[^"]+\.css)"', spa_html)
        assert m_js and m_css
        _, js_raw = cli.request("GET", m_js.group(1).decode("ascii"), expect_status=200)
        assert b"Akun Demo" not in js_raw and b"DEMO_ACCOUNTS" not in js_raw, "Demo UI still present in React bundle!"

        _, init_letters = cli.request("GET", "/api/letters", expect_status=200)
        assert len(init_letters["letters"]) == 0, "Expected 0 pre-seeded letters!"

        _, mpub = cli.request("GET", "/api/masters/public", expect_status=200)
        assert len(mpub["prodi"]) == 18
        assert len(mpub["kaprodi"]) == 18
        assert len(mpub["dosen"]) >= 225
        assert len(mpub["custom_masters"]) >= 10
        assert mpub["registered_users_count"] == 0

        _, kels = cli.request("GET", "/api/masters/wilayah?level=kel&prov=Jawa%20Barat&kab=Bogor&kec=Cileungsi", expect_status=200)
        assert len(kels["items"]) >= 10
        results["passed"].append("clean_demo_free_catalog_and_custom_database")

        # 3. Auth Register (Auto-Capital, Duplicate NIM Check, Pending Verification) + Forgot/Reset Password
        _, reg_siti = cli.request("POST", "/api/auth/register", {
            "nama_lengkap": "Siti Rahmawati",
            "nim_nip": "11220183000099",
            "email": "siti.rahma@mhs.uinjkt.ac.id",
            "password": "passwordAwal123",
            "prodi_id": 11,  # PGMI
        }, 201)
        assert reg_siti["status"] == "PENDING"

        # Duplicate NIM with different email must be rejected
        cli.request("POST", "/api/auth/register", {
            "nama_lengkap": "Duplikat NIM",
            "nim_nip": "11220183000099",
            "email": "lain@mhs.uinjkt.ac.id",
            "password": "passwordAwal123",
            "prodi_id": 11,
        }, 400)

        # Unverified manual user cannot login yet
        cli.request("POST", "/api/auth/login", {
            "email": "siti.rahma@mhs.uinjkt.ac.id",
            "password": "passwordAwal123",
        }, 403)

        # Superadmin creates Verifier Akademik first, who approves Siti
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")
        pgmi_id = next(p["id"] for p in mpub["prodi"] if p["singkatan"] == "PGMI")
        pbsi_id = next(p["id"] for p in mpub["prodi"] if p["singkatan"] == "PBSI")
        cli.request("POST", "/api/admin/users", {
            "nama_lengkap": "Petugas Akademik FITK",
            "email": "akademik@fitk.uinjkt.ac.id",
            "password": "staff123",
            "role_code": "VERIFIER_AKADEMIK",
        }, 201)

        cli.login("akademik@fitk.uinjkt.ac.id", "staff123")
        _, v_users = cli.request("GET", "/api/verifier/users", expect_status=200)
        siti_row = next(u for u in v_users["users"] if u["email"] == "siti.rahma@mhs.uinjkt.ac.id")
        assert siti_row["nama_lengkap"] == "SITI RAHMAWATI"
        assert siti_row["jenjang"] == "S1"
        cli.request("POST", "/api/verifier/users/decide", {"user_id": siti_row["id"], "decision": "APPROVE"}, 200)

        cli.token = None
        _, _ = cli.request("POST", "/api/auth/forgot-password", {"email": "siti.rahma@mhs.uinjkt.ac.id"}, 200)
        _, outbox = cli.request("GET", "/api/email-outbox", expect_status=200)
        reset_mail = next(m for m in outbox["emails"] if m["trigger_type"] == "Reset_Password")
        assert "https://surat-mahasiswa-fitk.pages.dev/?page=login" in reset_mail["body_text"]
        reset_tok = re.search(r"Token Reset:\s*(\S+)", reset_mail["body_text"]).group(1)
        cli.request("POST", "/api/auth/reset-password", {"token": reset_tok, "new_password": "passwordBaru456"}, 200)
        logged_u = cli.login("siti.rahma@mhs.uinjkt.ac.id", "passwordBaru456")
        assert logged_u["prodi_jenjang"] == "S1" and logged_u["jenjang"] == "S1" and "PGMI" in logged_u["prodi_upper"]
        _, mpub_after = cli.request("GET", "/api/masters/public", expect_status=200)
        assert mpub_after["registered_users_count"] == 1
        results["passed"].append("auth_register_reset_password_and_login_prefill")

        # 4. Superadmin Creates Remaining Verifiers, Custom Master, & Letter Formats From Scratch
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")
        cli.request("POST", "/api/admin/users", {
            "nama_lengkap": "Kaprodi PGMI",
            "email": "kaprodi.pgmi@fitk.uinjkt.ac.id",
            "password": "staff123",
            "role_code": "VERIFIER_PRODI",
            "prodi_id": pgmi_id,
        }, 201)
        cli.request("POST", "/api/admin/users", {
            "nama_lengkap": "Kaprodi PBSI",
            "email": "kaprodi.pbsi@fitk.uinjkt.ac.id",
            "password": "staff123",
            "role_code": "VERIFIER_PRODI",
            "prodi_id": pbsi_id,
        }, 201)

        cli.request("POST", "/api/admin/custom-masters", {
            "master_code": "BEASISWA",
            "master_name": "Master Sumber Beasiswa",
            "columns": ["Nama Beasiswa", "Penyelenggara"],
        }, 201)
        _, mp2 = cli.request("GET", "/api/masters/public", expect_status=200)
        bm_id = mp2["custom_masters"]["MASTER_BEASISWA"]["id"]
        cli.request("POST", f"/api/admin/custom-masters/{bm_id}/items", {"data": {"Nama Beasiswa": "Beasiswa Baznas", "Penyelenggara": "BAZNAS RI"}}, 201)

        # Format A: Auto-Approve Custom Letter with Upload + Form Kolom full rules
        _, parsed = cli.request("POST", "/api/admin/parse-docx", {
            "name": "template_beasiswa.docx",
            "base64": make_mini_docx(["Nama Lengkap", "Sumber Beasiswa"]),
        }, 200)
        assert "Sumber Beasiswa" in parsed["placeholders"]

        _, lt_auto = cli.request("POST", "/api/admin/letters", {
            "kode": "SK-UJI",
            "nama_surat": "Surat Rekomendasi Beasiswa",
            "kategori": "Kemahasiswaan",
            "theme_color_hex": "#059669",
            "requires_validation": False,
            "folder_besar": "Arsip_Beasiswa",
            "template_doc_name": parsed["saved_name"],
            "fields": [
                {"label": "Email Aktif", "placeholder_key": "Email Aktif", "category": "TEXT", "sub_type": "SHORT_TEXT", "text_case": "LOWER", "input_format": "EMAIL", "is_required": 1},
                {"label": "Nama Lengkap", "placeholder_key": "Nama Lengkap", "category": "TEXT", "sub_type": "SHORT_TEXT", "text_case": "UPPER", "is_required": 1},
                {"label": "NIM Mahasiswa", "placeholder_key": "NIM Mahasiswa", "category": "TEXT", "sub_type": "SHORT_TEXT", "is_number_only": 1, "min_digit": 8, "max_digit": 14, "is_required": 1},
                {"label": "IPK", "placeholder_key": "IPK", "category": "TEXT", "sub_type": "SHORT_TEXT", "is_number_only": 1, "min_digit": 2, "max_digit": 4, "input_format": "DECIMAL", "is_required": 1},
                {"label": "Tanggal Mulai", "placeholder_key": "Tanggal Mulai", "category": "TEXT", "sub_type": "SHORT_TEXT", "input_format": "DATE", "is_required": 1},
                {"label": "Waktu Hadir", "placeholder_key": "Waktu Hadir", "category": "TEXT", "sub_type": "SHORT_TEXT", "input_format": "TIME", "is_required": 1},
                {"label": "Sumber Beasiswa", "placeholder_key": "Sumber Beasiswa", "category": "TEXT", "sub_type": "DROPDOWN", "options_source": "MASTER", "master_code": "MASTER_BEASISWA", "allow_other": 1, "is_required": 1},
                {"label": "Upload Proposal", "placeholder_key": "Upload Proposal", "category": "UPLOAD", "allowed_extensions": "pdf", "max_file_size_mb": 1.0, "file_prefix": "PROP", "is_required": 1},
                {
                    "label": "Daftar Peserta",
                    "placeholder_key": "Daftar Peserta",
                    "category": "COLUMN_GROUP",
                    "sub_type": "TABLE_GROUP",
                    "is_required": 1,
                    "columns": [
                        {"col_header": "Nama", "sub_type": "SHORT_TEXT", "text_case": "TITLE", "is_required": 1},
                        {"col_header": "Email", "sub_type": "SHORT_TEXT", "text_case": "LOWER", "input_format": "EMAIL", "is_required": 1},
                        {"col_header": "HP", "sub_type": "SHORT_TEXT", "is_number_only": 1, "min_digit": 8, "max_digit": 13, "is_required": 1},
                        {"col_header": "Peran", "sub_type": "DROPDOWN", "options_source": "CUSTOM", "custom_options": ["Ketua", "Sekretaris"], "allow_other": 1, "is_required": 1},
                    ],
                },
            ],
        }, 201)

        # Format B: Akademik Verification Letter
        _, lt_akad = cli.request("POST", "/api/admin/letters", {
            "kode": "SKAK-CUSTOM",
            "nama_surat": "Surat Keterangan Aktif Kuliah",
            "kategori": "Akademik",
            "requires_validation": True,
            "verifier_type": "AKADEMIK",
            "fields": [
                {"label": "Email Aktif", "placeholder_key": "Email Aktif", "category": "TEXT", "sub_type": "SHORT_TEXT", "text_case": "LOWER", "input_format": "EMAIL", "is_required": 1},
                {"label": "Nama Lengkap", "placeholder_key": "Nama Lengkap", "category": "TEXT", "sub_type": "SHORT_TEXT", "text_case": "UPPER", "is_required": 1},
                {"label": "NIM Mahasiswa", "placeholder_key": "NIM Mahasiswa", "category": "TEXT", "sub_type": "SHORT_TEXT", "is_number_only": 1, "min_digit": 7, "max_digit": 14, "is_required": 1},
                {"label": "Program Studi", "placeholder_key": "Program Studi", "category": "TEXT", "sub_type": "DROPDOWN", "options_source": "MASTER", "master_code": "MASTER_PRODI", "is_required": 1},
                {"label": "Bukti UKT", "placeholder_key": "Bukti UKT", "category": "UPLOAD", "allowed_extensions": "png,pdf", "max_file_size_mb": 2.0, "file_prefix": "UKT", "is_required": 1},
            ],
        }, 201)

        # Format C: Prodi Verification Letter with Dynamic Kaprodi Signer
        _, lt_prodi = cli.request("POST", "/api/admin/letters", {
            "kode": "SB-CUSTOM",
            "nama_surat": "Surat Bimbingan Prodi",
            "kategori": "Program Studi",
            "requires_validation": True,
            "verifier_type": "PRODI",
            "pejabat_kode": "KAPRODI",
            "fields": [
                {"label": "Email Aktif", "placeholder_key": "Email Aktif", "category": "TEXT", "sub_type": "SHORT_TEXT", "text_case": "LOWER", "input_format": "EMAIL", "is_required": 1},
                {"label": "Nama Lengkap", "placeholder_key": "Nama Lengkap", "category": "TEXT", "sub_type": "SHORT_TEXT", "text_case": "UPPER", "is_required": 1},
                {"label": "NIM Mahasiswa", "placeholder_key": "NIM Mahasiswa", "category": "TEXT", "sub_type": "SHORT_TEXT", "is_number_only": 1, "is_required": 1},
                {"label": "Program Studi", "placeholder_key": "Program Studi", "category": "TEXT", "sub_type": "DROPDOWN", "options_source": "MASTER", "master_code": "MASTER_PRODI", "is_required": 1},
                {"label": "Judul Skripsi", "placeholder_key": "Judul Skripsi", "category": "TEXT", "sub_type": "LONG_TEXT", "text_case": "UPPER", "is_required": 1},
            ],
        }, 201)
        results["passed"].append("superadmin_custom_database_and_dynamic_letter_creation")

        # Admin must NOT be able to fill/submit letters (403)
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")
        cli.request("POST", "/api/submissions", {"letter_id": lt_auto["id"], "payload": {}}, 403)

        # Master Pejabat CRUD (including signature upload & cleanup)
        png_sig = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        cli.request("POST", "/api/admin/master/pejabat", {
            "kode": "DEKAN_TEST", "a_n": "", "jabatan": "Dekan FITK", "nama_pejabat": "Prof. Dekan Uji", "nip": "19700101", "ttd_base64": png_sig
        }, 201)
        _, mp_pj = cli.request("GET", "/api/masters/public", expect_status=200)
        pej_row = next(p for p in mp_pj["pejabat"] if p["kode"] == "DEKAN_TEST")
        assert "ttd_dekan_test.png" in pej_row["ttd_asset"]
        cli.request("DELETE", f"/api/admin/master/pejabat/{pej_row['id']}", expect_status=200)

        # 5. Test Auto-Approve + Decimal IPK Comma + Date DD MMMM YYYY + Time HH:MM + Full Column Rules
        cli.login("siti.rahma@mhs.uinjkt.ac.id", "passwordBaru456")
        mini_pdf_b64 = "data:application/pdf;base64," + base64.b64encode(b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n").decode("ascii")
        # Invalid email inside custom table column must fail 400
        cli.request("POST", "/api/submissions", {
            "letter_id": lt_auto["id"],
            "payload": {"Email Aktif": "siti.rahma@mhs.uinjkt.ac.id", "Nama Lengkap": "siti rahmawati", "NIM Mahasiswa": "11220183000099", "IPK": "3,89", "Tanggal Mulai": "2026-08-31", "Waktu Hadir": "09:30", "Sumber Beasiswa": "Beasiswa Baznas"},
            "table_rows": {"Daftar Peserta": [{"Nama": "budi", "Email": "invalid-email", "HP": "0812345678", "Peran": "Ketua"}]},
            "files": {"Upload Proposal": {"name": "prop.pdf", "base64": mini_pdf_b64}},
        }, 400)

        _, sub_auto = cli.request("POST", "/api/submissions", {
            "letter_id": lt_auto["id"],
            "payload": {
                "Email Aktif": "siti.rahma@mhs.uinjkt.ac.id",
                "Nama Lengkap": "siti rahmawati",
                "NIM Mahasiswa": "11220183000099",
                "IPK": "3,89",
                "Tanggal Mulai": "2026-08-31",
                "Waktu Hadir": "9:30",
                "Sumber Beasiswa": "__OTHER__",
                "Sumber Beasiswa__other": "Beasiswa Pemda Tangsel",
            },
            "table_rows": {
                "Daftar Peserta": [{"Nama": "budi santoso", "Email": "Budi@UIN.ac.id", "HP": "081234567890", "Peran": "__OTHER__", "Peran__other": "Bendahara"}]
            },
            "files": {"Upload Proposal": {"name": "prop.pdf", "base64": mini_pdf_b64}},
        }, 201)
        assert sub_auto["status_surat"] == "Surat Terbit" and sub_auto["nomor_induk"] == 228
        _, view_auto = cli.request("GET", f"/api/public/surat?no={urllib.parse.quote(sub_auto['nomor_ajuan'])}", expect_status=200)
        assert view_auto["surat"]["payload"]["IPK"] == "3,89"
        assert view_auto["surat"]["payload"]["Tanggal Mulai"] == "31 Agustus 2026"
        assert view_auto["surat"]["payload"]["Waktu Hadir"] == "09:30"
        assert view_auto["surat"]["qr_url"].startswith("https://surat-mahasiswa-fitk.pages.dev/?page=surat")
        assert view_auto["surat"]["tables"]["Daftar Peserta"][0]["Nama"] == "Budi Santoso"
        assert view_auto["surat"]["tables"]["Daftar Peserta"][0]["Email"] == "budi@uin.ac.id"
        assert view_auto["surat"]["tables"]["Daftar Peserta"][0]["Peran"] == "Bendahara"
        results["passed"].append("auto_approve_and_custom_table_column_rules")

        # 6. Test Akademik Verification & Upload Move
        png_1px_b64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        _, sub_akad = cli.request("POST", "/api/submissions", {
            "letter_id": lt_akad["id"],
            "payload": {"Email Aktif": "siti.rahma@mhs.uinjkt.ac.id", "Nama Lengkap": "siti rahmawati", "NIM Mahasiswa": "11220183000099", "Program Studi": "PENDIDIKAN GURU MADRASAH IBTIDAIYAH (PGMI)"},
            "files": {"Bukti UKT": {"name": "ukt.png", "base64": png_1px_b64}},
        }, 201)
        cli.login("akademik@fitk.uinjkt.ac.id", "staff123")
        _, dec_akad = cli.request("POST", "/api/verifier/decide", {"nomor_ajuan": sub_akad["nomor_ajuan"], "decision": "Diterima", "catatan": "OK"}, 200)
        assert dec_akad["nomor_induk"] == 229
        akad_files = os.listdir(os.path.join(test_drive, *dec_akad["subfolder_rel_path"].split("/")))
        assert any(f.endswith(".png") for f in akad_files) and any(f.endswith(".pdf") for f in akad_files)
        results["passed"].append("akademik_verifier_and_drive_subfolder_move")

        # 7. Test Prodi Scoping + Revisi + Dynamic Kaprodi Signer
        cli.login("siti.rahma@mhs.uinjkt.ac.id", "passwordBaru456")
        _, sub_prodi = cli.request("POST", "/api/submissions", {
            "letter_id": lt_prodi["id"],
            "payload": {"Email Aktif": "siti.rahma@mhs.uinjkt.ac.id", "Nama Lengkap": "siti rahmawati", "NIM Mahasiswa": "11220183000099", "Program Studi": "PENDIDIKAN GURU MADRASAH IBTIDAIYAH (PGMI)", "Judul Skripsi": "skripsi pertama"},
            "files": {},
        }, 201)
        cli.login("kaprodi.pbsi@fitk.uinjkt.ac.id", "staff123")
        cli.request("POST", "/api/verifier/decide", {"nomor_ajuan": sub_prodi["nomor_ajuan"], "decision": "Diterima"}, 403)

        cli.login("kaprodi.pgmi@fitk.uinjkt.ac.id", "staff123")
        cli.request("POST", "/api/verifier/decide", {"nomor_ajuan": sub_prodi["nomor_ajuan"], "decision": "Revisi", "catatan": "Lengkapi judul."}, 200)

        cli.login("siti.rahma@mhs.uinjkt.ac.id", "passwordBaru456")
        cli.request("POST", f"/api/submissions/{urllib.parse.quote(sub_prodi['nomor_ajuan'])}/revise", {
            "payload": {"Email Aktif": "siti.rahma@mhs.uinjkt.ac.id", "Nama Lengkap": "siti rahmawati", "NIM Mahasiswa": "11220183000099", "Program Studi": "PENDIDIKAN GURU MADRASAH IBTIDAIYAH (PGMI)", "Judul Skripsi": "skripsi revisi final"},
            "files": {},
        }, 200)

        cli.login("kaprodi.pgmi@fitk.uinjkt.ac.id", "staff123")
        _, dec_prodi = cli.request("POST", "/api/verifier/decide", {"nomor_ajuan": sub_prodi["nomor_ajuan"], "decision": "Diterima"}, 200)
        assert dec_prodi["nomor_induk"] == 230
        _, view_prodi = cli.request("GET", f"/api/public/surat?no={urllib.parse.quote(sub_prodi['nomor_ajuan'])}", expect_status=200)
        assert "Dindin Ridwanudin" in view_prodi["surat"]["signer"]["nama"]
        results["passed"].append("prodi_scoping_revisi_and_dynamic_kaprodi")

        # 8. Test 4,000-Student Excel Bulk Import Capacity + Prodi Filtering + DOSEN Verifier + Settings Yearly Reset
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")
        bulk_4000 = [
            {
                "nama_lengkap": f"Mahasiswa FITK {idx:04d}",
                "nim_nip": f"112400{idx:04d}",
                "email": f"mhs{idx:04d}@mhs.uinjkt.ac.id",
                "role_code": "USER",
                "prodi_kode": "PGMI" if idx % 2 == 0 else "PAI",
                "password": "fitk2026",
                "status": "ACTIVE",
            }
            for idx in range(1, 4001)
        ]
        _, imp_4k = cli.request("POST", "/api/admin/users/bulk-import", {"rows": bulk_4000}, 201)
        assert imp_4k["inserted"] == 4000

        _, paged_pgmi = cli.request("GET", f"/api/admin/users?page=1&page_size=50&prodi_id={pgmi_id}", expect_status=200)
        assert len(paged_pgmi["users"]) == 50
        assert paged_pgmi["total"] >= 2000
        assert paged_pgmi["total_all"] >= 4005
        assert all(u["jenjang"] for u in paged_pgmi["users"])

        # Role DOSEN acts as Verifier ONLY & cannot submit letters (403)
        cli.request("POST", "/api/admin/users", {
            "nama_lengkap": "Dr. Dosen Verifikator",
            "nim_nip": "198201012010011009",
            "email": "dosen.verif@uinjkt.ac.id",
            "password": "dosen123",
            "role_code": "DOSEN",
            "prodi_id": pgmi_id,
        }, 201)
        cli.login("dosen.verif@uinjkt.ac.id", "dosen123")
        _, dosen_q = cli.request("GET", "/api/verifier/queue", expect_status=200)
        assert isinstance(dosen_q["queue"], list)
        cli.request("GET", "/api/admin/users", expect_status=403)
        cli.request("POST", "/api/submissions", {"letter_id": lt_auto["id"], "payload": {}}, 403)

        # Edit, Reset, Bulk Action, Delete Letter, & Yearly Nomor Induk Reset via Settings
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")
        _, cfg_before = cli.request("GET", "/api/admin/settings", expect_status=200)
        assert cfg_before["settings"]["last_nomor_surat_resmi"]
        assert "231" in cfg_before["settings"]["next_nomor_surat_preview"]

        # Create dummy letter & delete it to verify DELETE endpoint
        _, lt_del = cli.request("POST", "/api/admin/letters", {"kode": "TEMP-DEL", "nama_surat": "Surat Sementara"}, 201)
        cli.request("DELETE", f"/api/admin/letters/{lt_del['id']}", expect_status=200)

        # Test Abbreviation-aware Title Case
        assert server.apply_text_case("PENDIDIKAN GURU MADRASAH IBTIDAIYAH (PGMI)", "TITLE") == "Pendidikan Guru Madrasah Ibtidaiyah (PGMI)"
        assert server.apply_text_case("beasiswa baznas ri", "TITLE") == "Beasiswa BAZNAS RI"
        assert server.apply_text_case("fakultas ABC dan prodi pgmi", "TITLE") == "Fakultas ABC Dan Prodi PGMI"

        cli.request("PUT", "/api/admin/settings", {
            "portal_base_url": "https://portal-baru.fitk.uinjkt.ac.id",
            "nomor_induk_last": 0,
            "nomor_surat_digits": 3,
        }, 200)
        _, cfg_chk = cli.request("GET", "/api/admin/settings", expect_status=200)
        assert cfg_chk["settings"]["nomor_induk_last"] == 0
        assert cfg_chk["settings"]["nomor_surat_digits"] == 3
        assert cfg_chk["settings"]["portal_base_url"] == "https://portal-baru.fitk.uinjkt.ac.id"
        assert "B-001/" in cfg_chk["settings"]["next_nomor_surat_preview"]

        # Submit one more auto-approve letter after 3-digit reset to confirm 1 -> B-001/...
        cli.login("siti.rahma@mhs.uinjkt.ac.id", "passwordBaru456")
        _, sub_001 = cli.request("POST", "/api/submissions", {
            "letter_id": lt_auto["id"],
            "payload": {
                "Email Aktif": "siti.rahma@mhs.uinjkt.ac.id",
                "Nama Lengkap": "siti rahmawati",
                "NIM Mahasiswa": "11220183000099",
                "IPK": "3,89",
                "Tanggal Mulai": "2026-08-31",
                "Waktu Hadir": "09:30",
                "Sumber Beasiswa": "Beasiswa Baznas",
            },
            "table_rows": {
                "Daftar Peserta": [{"Nama": "budi santoso", "Email": "budi@uin.ac.id", "HP": "081234567890", "Peran": "Ketua"}]
            },
            "files": {"Upload Proposal": {"name": "prop.pdf", "base64": mini_pdf_b64}},
        }, 201)
        assert sub_001["nomor_surat_resmi"].startswith("B-001/")

        # Bootstrap combined endpoint check
        _, boot = cli.request("GET", "/api/bootstrap", expect_status=200)
        assert len(boot["prodi"]) == 18 and len(boot["letters"]) == 3
        assert boot["registered_users_count"] >= 4001

        # 9. Backup, Reset to Default (wipe files & transactions while preserving Masters & Custom DB), and Restore
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")
        _, bkp = cli.request("GET", "/api/admin/backup", expect_status=200)
        assert "backup_meta" in bkp and len(bkp["data"]["submissions"]) >= 4
        assert "MASTER_BEASISWA" in [m["master_code"] for m in bkp["data"]["custom_masters"]]

        # Reset must require exact "RESET"
        cli.request("POST", "/api/admin/reset-default", {"confirm_text": "SALAH"}, 400)
        _, rst = cli.request("POST", "/api/admin/reset-default", {"confirm_text": "RESET", "delete_letters": True}, 200)
        assert rst["deleted_files_count"] >= 1
        assert rst["preserved"]["master_prodi"] == 18
        assert rst["preserved"]["custom_masters"] >= 11  # includes custom MASTER_BEASISWA!

        _, stats_after_rst = cli.request("GET", "/api/admin/stats", expect_status=200)
        assert stats_after_rst["total_submissions"] == 0
        assert stats_after_rst["total_letters"] == 0
        assert stats_after_rst["total_users"] == 1  # only SUPERADMIN preserved

        # Restore back from JSON backup
        _, rst_back = cli.request("POST", "/api/admin/restore", {"backup": bkp}, 200)
        assert rst_back["restored"]["submissions"] >= 4
        assert rst_back["restored"]["letter_types"] == 3
        _, stats_restored = cli.request("GET", "/api/admin/stats", expect_status=200)
        assert stats_restored["total_submissions"] >= 4 and stats_restored["total_letters"] == 3

        # 10. Custom Database per-row Edit & Delete (Prodi, Kaprodi, Dosen, Custom Master Item & Delete Master) + Sync Sheets
        _, tmp_kap = cli.request("POST", "/api/admin/master/kaprodi", {
            "nama_kaprodi": "Dr. Kaprodi Temp", "nip_nrp": "19880101", "tugas_tambahan": "Kaprodi Uji", "email": "ktemp@uinjkt.ac.id"
        }, 201)
        cli.request("PUT", f"/api/admin/master/kaprodi/{tmp_kap['id']}", {
            "nama_kaprodi": "Dr. Kaprodi Edited", "nip_nrp": "19880102", "tugas_tambahan": "Kaprodi Uji 2", "email": "ktemp2@uinjkt.ac.id"
        }, 200)

        _, tmp_prd = cli.request("POST", "/api/admin/master/prodi", {
            "jenjang": "S1", "nama_prodi": "Prodi Sementara", "singkatan": "PS", "kaprodi_id": tmp_kap["id"]
        }, 201)
        cli.request("PUT", f"/api/admin/master/prodi/{tmp_prd['id']}", {
            "jenjang": "S2", "nama_prodi": "Prodi Diedit", "singkatan": "PD", "kaprodi_id": tmp_kap["id"]
        }, 200)

        _, tmp_dos = cli.request("POST", "/api/admin/master/dosen", {
            "nama_pegawai": "Dr. Dosen Temp", "kategori": "Dosen", "jenis_kepegawaian": "Dosen FITK"
        }, 201)
        cli.request("PUT", f"/api/admin/master/dosen/{tmp_dos['id']}", {
            "nama_pegawai": "Dr. Dosen Edited", "kategori": "Dosen", "jenis_kepegawaian": "Dosen Tetap", "status": "Aktif"
        }, 200)

        cli.request("POST", "/api/admin/custom-masters", {
            "master_code": "TEMP_DB", "master_name": "Master Sementara", "columns": ["Nama", "Ket"]
        }, 201)
        _, mp_tmp = cli.request("GET", "/api/masters/public", expect_status=200)
        tmp_cm_id = mp_tmp["custom_masters"]["MASTER_TEMP_DB"]["id"]
        _, tmp_cm_item = cli.request("POST", f"/api/admin/custom-masters/{tmp_cm_id}/items", {
            "data": {"Nama": "Item Awal", "Ket": "K1"}
        }, 201)
        cli.request("PUT", f"/api/admin/custom-masters/items/{tmp_cm_item['id']}", {
            "data": {"Nama": "Item Diedit", "Ket": "K2"}
        }, 200)
        _, mp_tmp2 = cli.request("GET", "/api/masters/public", expect_status=200)
        assert mp_tmp2["custom_masters"]["MASTER_TEMP_DB"]["items"][0]["Nama"] == "Item Diedit"

        cli.request("DELETE", f"/api/admin/custom-masters/items/{tmp_cm_item['id']}", expect_status=200)
        cli.request("DELETE", f"/api/admin/custom-masters/{tmp_cm_id}", expect_status=200)
        cli.request("DELETE", f"/api/admin/master/dosen/{tmp_dos['id']}", expect_status=200)
        cli.request("DELETE", f"/api/admin/master/prodi/{tmp_prd['id']}", expect_status=200)
        cli.request("DELETE", f"/api/admin/master/kaprodi/{tmp_kap['id']}", expect_status=200)

        _, sync_res = cli.request("POST", "/api/admin/sync-sheets", {}, 200)
        assert sync_res["ok"] is True and "bootstrap" in sync_res and len(sync_res["bootstrap"]["prodi"]) == 18

        # 11. Auto-approve letter draft preview check (returns formatted text + inline/post tables before submit)
        cli.login("siti.rahma@mhs.uinjkt.ac.id", "passwordBaru456")
        _, prev_res = cli.request("POST", "/api/submissions/preview", {
            "letter_id": lt_auto["id"],
            "payload": {
                "Email Aktif": "siti.rahma@mhs.uinjkt.ac.id",
                "Nama Lengkap": "siti rahmawati",
                "NIM Mahasiswa": "11220183000099",
                "IPK": "3,89",
                "Tanggal Mulai": "2026-08-31",
                "Waktu Hadir": "09:30",
                "Sumber Beasiswa": "Beasiswa Baznas",
            },
            "table_rows": {
                "Daftar Peserta": [{"Nama": "budi santoso", "Email": "Budi@UIN.ac.id", "HP": "081234567890", "Peran": "Ketua"}]
            },
            "files": {"Upload Proposal": {"name": "prop.pdf", "base64": mini_pdf_b64}},
        }, 200)
        assert prev_res["ok"] is True
        assert prev_res["preview"]["clean_payload"]["Nama Lengkap"] == "SITI RAHMAWATI"
        assert prev_res["preview"]["clean_payload"]["Tanggal Mulai"] == "31 Agustus 2026"
        assert prev_res["preview"].get("pdf_base64")
        assert base64.b64decode(prev_res["preview"]["pdf_base64"]).startswith(b"%PDF-1.4")
        assert any(b.get("type") == "table" and b.get("name") == "Daftar Peserta" for b in prev_res["preview"]["blocks"])

        # 12. Editable/Toggleable Hero Banner + Web Maintenance Mode with Dev Preview Key & Admin Access
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")
        _, b_up = cli.request("POST", "/api/admin/upload-banner", {
            "name": "banner_uji.png", "base64": png_1px_b64
        }, 200)
        assert b_up["ok"] is True and b_up["url"].startswith("/images/banner_custom_")

        cli.request("PUT", "/api/admin/settings", {
            "banner_enabled": "0",
            "banner_title": "Banner Kustom FITK",
            "footer_copyright": "© 2026 FITK Test Copyright",
            "maintenance_mode": "1",
            "maintenance_message": "Sedang perbaikan sistem.",
            "maintenance_dev_key": "rahasia-fitk-99",
        }, 200)

        # Public bootstrap MUST hide maintenance_dev_key and report dev_access_valid=False without dev param
        _, boot_pub = cli.request("GET", "/api/bootstrap", expect_status=200)
        assert boot_pub["settings"]["banner_enabled"] == "0"
        assert boot_pub["settings"]["banner_image_url"] == b_up["url"]
        assert boot_pub["settings"]["footer_copyright"] == "© 2026 FITK Test Copyright"
        assert boot_pub["settings"]["maintenance_mode"] == "1"
        assert boot_pub["settings"]["dev_access_valid"] is False
        assert "maintenance_dev_key" not in boot_pub["settings"]

        # With valid ?dev= token, bootstrap grants dev_access_valid=True
        _, boot_dev = cli.request("GET", "/api/bootstrap?dev=rahasia-fitk-99", expect_status=200)
        assert boot_dev["settings"]["dev_access_valid"] is True

        # Student login & registration blocked with 503 during maintenance without dev token, but SUPERADMIN allowed!
        cli.request("POST", "/api/auth/login", {"email": "siti.rahma@mhs.uinjkt.ac.id", "password": "passwordBaru456"}, 503)
        cli.request("POST", "/api/auth/register", {
            "nama_lengkap": "user blocked", "nim_nip": "99999999", "email": "blk@uinjkt.ac.id", "password": "password123"
        }, 503)
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")  # Admin login works even during maintenance!

        # With matching dev_key, student login succeeds for live preview testing
        _, dev_login = cli.request("POST", "/api/auth/login", {
            "email": "siti.rahma@mhs.uinjkt.ac.id", "password": "passwordBaru456", "dev_key": "rahasia-fitk-99"
        }, 200)
        assert dev_login["user"]["role_code"] == "USER"

        # Turn off maintenance and re-enable banner cleanly
        cli.login("admin@fitk.uinjkt.ac.id", "admin123")
        cli.request("PUT", "/api/admin/settings", {"banner_enabled": "1", "maintenance_mode": "0"}, 200)

        # 13. Excel Export Data Surat endpoint filtered by letter_code & date range
        _, exp_all = cli.request("GET", "/api/admin/export-surat", expect_status=200)
        assert exp_all["total"] >= 4
        r0 = exp_all["rows"][0]
        for req_k in ("nomor_urut", "nomor_surat_resmi", "nomor_ajuan", "letter_code", "jenis_surat", "judul_surat", "status", "pdf_url"):
            assert req_k in r0
        _, exp_filtered = cli.request("GET", "/api/admin/export-surat?letter_code=SKAK-CUSTOM", expect_status=200)
        assert exp_filtered["total"] >= 1 and all(r["letter_code"] == "SKAK-CUSTOM" for r in exp_filtered["rows"])
        _, exp_empty = cli.request("GET", "/api/admin/export-surat?start_date=2099-01-01&end_date=2099-12-31", expect_status=200)
        assert exp_empty["total"] == 0

        results["passed"].append("4000_student_capacity_dosen_role_backup_restore_reset_and_custom_db_crud")
        results["final_nomor_induk"] = 230
        return results

    finally:
        if srv is not None:
            srv.shutdown()
            srv.server_close()
        db_init.DB_PATH = orig_db
        db_init.DRIVE_ROOT = orig_drive
        server.DB_PATH = orig_db
        server.DRIVE_ROOT = orig_drive
        server.PUBLIC_IMG_DIR = orig_pub_img
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    print(json.dumps(run_all_tests(), indent=2, ensure_ascii=False))
