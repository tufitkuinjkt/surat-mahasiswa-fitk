# Aplikasi Persuratan Digital FITK UIN Syarif Hidayatullah Jakarta

Sistem pengelolaan persuratan akademik & kemahasiswaan berbasis **React.js (`.jsx`) + Tailwind CSS v3 + Framer Motion + Lucide Icons**, dengan dukungan dual backend:
1. **Google Apps Script + Google Sheets + Google Drive** (`google_apps_script/`) untuk produksi di Google Workspace.
2. **Local Preview Server + SQLite + Local Drive Simulator** (`local_app/`) untuk pengujian lokal sebelum deploy.

---

## Struktur Repositori
- `PRD_Aplikasi_Persuratan_Digital_FITK.md` — Dokumen Product Requirements (PRD) lengkap.
- `local_app/` — Aplikasi lokal (Backend Python 3 stdlib + SQLite + Generator QR/PDF + Frontend React Vite Tailwind v3).
  - `local_app/frontend/` — Source code React (`.jsx`), Tailwind CSS v3, Framer Motion, Lucide Icons.
  - `local_app/server.py` & `local_app/db_init.py` — API Server & Database Seeder (Custom Database siap pakai).
  - `local_app/tests/test_e2e.py` — Pengujian *end-to-end* terisolasi.
- `google_apps_script/` — Backend siap-deploy untuk Google Workspace:
  - `google_apps_script/gas_backend/` (`Config.gs`, `SheetsDb.gs`, `Auth.gs`, `DriveMailer.gs`, `Code.gs`, `appsscript.json`)
  - `google_apps_script/seed_exports/` (`custom_database_seed.json` & `wilayah_tree_seed.json`)
  - `google_apps_script/README_DEPLOY_GAS.md` — Panduan langkah demi langkah setup Google Sheets, Drive, dan Web App Apps Script.
  - `google_apps_script/test_gas_mock.mjs` — Harness verifikasi Node.js untuk menguji seluruh fungsi `.gs`.

---

## Menjalankan Preview Lokal
```bash
# 1. Jalankan server backend + hasil build React di http://localhost:8765/
cd local_app
python server.py

# 2. (Opsional) Mode development Vite hot-reload di http://localhost:5173/
cd local_app/frontend
npm install
npm run dev
```

Lihat panduan deploy Google Workspace lengkap di [google_apps_script/README_DEPLOY_GAS.md](google_apps_script/README_DEPLOY_GAS.md).
