# Panduan Deploy Backend Google Apps Script + Database Google Sheets & Google Drive

Seluruh backend aplikasi **Persuratan Digital FITK UIN Jakarta** siap dijalankan langsung di Google Workspace (**Google Apps Script + Google Sheets + Google Drive + Gmail/MailApp + Google Docs**) tanpa memerlukan server luar.

---

## Struktur File
- `google_apps_script/gas_backend/appsscript.json` — Manifest proyek Apps Script (`V8`, `Asia/Jakarta`, izin Sheets/Drive/Docs/MailApp).
- `google_apps_script/gas_backend/Config.gs` — Konstanta nama sheet, keamanan SHA-256 + salt, tanda tangan QR, normalisasi huruf, & helper tanggal Indonesia.
- `google_apps_script/gas_backend/SheetsDb.gs` — ORM Google Sheets & inisialisasi otomatis seluruh **18 sheet database** + struktur **Folder Besar Google Drive** (`setupDatabaseAndDrive()` & `importCustomDatabaseFromDrive()`).
- `google_apps_script/gas_backend/Auth.gs` — Login, Registrasi Pengguna Umum, Lupa/Reset Password (email otomatis via `MailApp`), & Session Token.
- `google_apps_script/gas_backend/DriveMailer.gs` — Validasi input/tabel/upload, penguncian `LockService.getScriptLock()` untuk Nomor Induk global, pembuatan **Subfolder otomatis per surat jadi** di Google Drive, pemindahan lampiran dari `_STAGING`, generasi PDF via **Google Docs Template** atau **HTML-to-PDF**, serta pengiriman email resmi.
- `google_apps_script/gas_backend/Code.gs` — Router Web App (`doGet`, `doPost`) dan bridge `apiProxy` untuk frontend React JSX.
- `google_apps_script/seed_exports/`:
  - `custom_database_seed.json` — Ekspor **Custom Database** (18 Prodi, 18 Kaprodi, 225 Dosen, 3 Pejabat, 10 Custom Masters & itemnya, serta baseline 25 Nomor Induk Surat — **tanpa data/surat demo**).
  - `wilayah_tree_seed.json` — Indeks pohon 83.762 wilayah Indonesia untuk *cascade dropdown* cepat di Apps Script.

---

## Langkah Setup di Google Workspace

### 1. Buat Proyek Google Apps Script & Salin Kode Backend
1. Buka [https://script.google.com](https://script.google.com) → **New Project**.
2. Aktifkan tampilan file manifest: **Project Settings** → centang **"Show `appsscript.json` manifest file in editor"**.
3. Isi `appsscript.json` dengan isi file `google_apps_script/gas_backend/appsscript.json`.
4. Buat 5 file script (**.gs**) di editor Apps Script lalu salin isinya masing-masing:
   - `Config.gs`
   - `SheetsDb.gs`
   - `Auth.gs`
   - `DriveMailer.gs`
   - `Code.gs`

### 2. Inisialisasi Database Google Sheets & Folder Google Drive (1 Klik)
1. Di dropdown fungsi di atas editor Apps Script, pilih fungsi **`setupDatabaseAndDrive`** → klik **Run**.
2. Berikan izin akses Google Sheets, Google Drive, Google Docs, dan MailApp.
3. Setelah selesai, sistem otomatis membuat di Google Drive Anda:
   - Folder **`FITK_Persuratan_Digital_Drive/`**
     - **`Arsip_Surat/`** (Folder Besar default penyimpanan surat jadi & lampiran)
     - **`_STAGING/`** (Folder sementara berkas upload sebelum disetujui)
     - **`_SYSTEM_TEMPLATES/`** (Folder template `.docx` & file seed Custom Database)
   - Spreadsheet **`DB_Persuratan_Digital_FITK`** dengan 18 tab tabel terformat rapi beserta akun awal **`SUPERADMIN`** (`admin@fitk.uinjkt.ac.id`, password awal `admin123` — segera ubah setelah login pertama!).

### 3. Impor Custom Database (Master Prodi, Kaprodi, Dosen, Wilayah & Custom Master)
1. Buka folder **`_SYSTEM_TEMPLATES`** yang baru terbuat di Google Drive Anda.
2. Upload dua file dari `google_apps_script/seed_exports/`:
   - `custom_database_seed.json`
   - `wilayah_tree_seed.json`
3. Kembali ke editor Apps Script → pilih fungsi **`importCustomDatabaseFromDrive`** → klik **Run**.
4. Seluruh data Master Prodi, Kaprodi, Dosen, Custom Master, dan baseline Nomor Induk akan masuk ke Google Sheets dalam hitungan detik.

### 4. Deploy Sebagai Web App
1. Klik **Deploy → New deployment**.
2. Pilih tipe **Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone` (`ANYONE_ANONYMOUS`)
3. Salin **Web App URL** (`https://script.google.com/macros/s/.../exec`).
4. Di Google Apps Script → **Project Settings → Script Properties**, tambahkan properti `FITK_WEBAPP_URL` berisi URL aplikasi web Anda agar tautan QR dan reset password di email mengarah ke domain yang benar.

### 5. Hubungkan Frontend React JSX ke Backend Google Apps Script
Di folder `local_app/frontend/`:
1. Buat file `.env.production` berisi:
   ```env
   VITE_GAS_WEBAPP_URL=https://script.google.com/macros/s/DEPLOYMENT_ID_ANDA/exec
   ```
2. Jalankan `npm run build`, lalu *host* isi folder `local_app/frontend/dist/` ke Cloudflare Pages, Vercel, Firebase Hosting, atau satukan ke `HtmlService` Apps Script (`api.js` otomatis mendeteksi kedua mode!).
