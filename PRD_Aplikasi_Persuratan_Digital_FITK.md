# Product Requirements Document (PRD)
# Aplikasi Persuratan Digital Terpadu FITK UIN Syarif Hidayatullah Jakarta

**Versi Dokumen:** 1.0  
**Tanggal:** 8 Desember 2026  
**Unit Pemilik:** Tata Usaha / Subbagian Akademik, Kemahasiswaan, dan Alumni — Fakultas Ilmu Tarbiyah dan Keguruan (FITK) UIN Syarif Hidayatullah Jakarta  
**Basis Infrastruktur:** Google Workspace (Google Apps Script, Google Sheets, Google Drive, Gmail/MailApp)  
**Dokumen Acuan Lapangan:** Hasil audit seluruh berkas dan folder pada direktori `Persuratan Digital FITK` (12 berkas `.xlsx`, 9 berkas `.docx`, aset logo, dan 70+ berkas `.pdf`/lampiran uji coba).

---

## 1. Ringkasan Eksekutif & Latar Belakang

### 1.1. Masalah yang Dihadapi Saat Ini
Saat ini layanan persuratan digital di lingkungan FITK UIN Syarif Hidayatullah Jakarta dibangun secara terpisah per jenis surat menggunakan Google Apps Script (GAS) yang berdiri sendiri-sendiri. Dari hasil penelusuran folder kerja, sudah terdapat **9 jenis persuratan** aktif (dalam 8 folder utama) yang masing-masing memiliki proyek Apps Script, URL Web App `/exec`, Spreadsheet transaksi, Template Google Docs (`.docx`), dan folder penyimpanan Google Drive sendiri, lalu digabungkan secara parsial ke satu workbook pusat `0 - Nomor Induk Surat & Validator Surat.xlsx` menggunakan fungsi `IMPORTRANGE`.

Dengan rencana ekspansi hingga **30 jenis persuratan**, pendekatan satu-script-satu-surat menimbulkan beberapa hambatan utama:
1. **Waktu Pengembangan & Pemeliharaan Lama:** Membuat, menduplikasi, dan menguji 30 proyek GAS beserta 30 Google Sheet terpisah sangat menyita waktu. Perubahan kecil (misalnya tata letak kop, format nomor surat, atau logika verifikasi) harus disunting ulang di 30 tempat berbeda.
2. **Duplikasi Data Master Berukuran Raksasa:** Setiap workbook surat saat ini menyimpan salinan lokal `Master Wilayah` (83.762 baris × 8 kolom), `Master Prodi`, `Master Semester`, dan bahkan `Master Dosen`/`Master Kaprodi`. Di `Surat Keterangan Lulus Kuliah.xlsx`, sheet `Master Wilayah` bahkan terduplikasi dua kali (`Master Wilayah` dan `Copy of Master Wilayah`), membebani ukuran file hingga >6 MB dan berisiko menyentuh batas kuota sel Google Sheets.
3. **Inkonsistensi Konfigurasi & Bug Template:** Audit terhadap berkas `.xlsx`, `.docx`, dan `.pdf` menemukan ketidaksinkronan antar surat, antara lain format bulan nomor surat (Romawi `IX` pada SKAK vs angka `09`/`10`/`11` pada surat lainnya), format huruf `Program Studi` (huruf kapital dengan singkatan di SKAK/SKL vs Title Case tanpa singkatan di SB/SIP), sheet `Pengaturan` yang belum sinkron dengan kolom form aktual, lampiran kelompok yang tertukar di tabel PDF, serta adanya halaman kosong berlebih di hasil PDF (`SKB`).
4. **Belum Ada Portal Terpadu & Kontrol Akses Berbasis Peran:** Mahasiswa harus membuka tautan Web App GAS yang berbeda-beda untuk tiap jenis surat, belum memiliki akun terpadu (beserta fitur lupa/reset password), belum ada pemetaan verifikasi otomatis berbasis Program Studi (Kaprodi/Admin Prodi vs Verifikator Fakultas), dan belum ada pengelolaan dinamis untuk form, database master, template, warna surat, serta pengelompokan subfolder otomatis di Google Drive.

### 1.2. Visi Solusi
Membangun **Satu Aplikasi Persuratan Digital Terpadu (One-Stop Metadata-Driven Letter Platform)** berbasis **Google Apps Script + Google Sheets + Google Drive** di mana:
- **Superadmin** cukup mengonfigurasi seluruh jenis surat (target 30+ jenis surat), database master, template dokumen/email, warna/tema surat, struktur folder Drive, alur validasi (tanpa validasi / verifikator fakultas / verifikator prodi), dan skema form dinamis dari satu antarmuka Admin — **tanpa perlu menulis ulang kode Apps Script untuk setiap surat baru**.
- **Pengguna Umum (Mahasiswa/Pemohon)** memiliki satu akun untuk mengajukan surat dengan form ringkas yang hanya menampilkan inputan relevan, melacak progres surat, dan menerima notifikasi email otomatis.
- **Verifikator (Tim Akademik/TU maupun Verifikator Prodi/Kaprodi)** melihat tampilan antrean yang bersih dan hanya berfokus pada data isian & berkas unggahan pemohon untuk diverifikasi (`Diterima`, `Revisi`, atau `Ditolak`), lalu sistem otomatis menerbitkan surat, menyusun folder Drive, dan mengirim email.
- **Publik / Instansi Eksternal** dapat memindai QR Code pada PDF surat untuk membuka halaman **View Surat Online (HTML)** sebagai bukti autentikasi keabsahan surat, maupun mengecek status melalui halaman **Tracking Surat**.

### 1.3. Tujuan & Metrik Keberhasilan (Success Metrics)
| Aspek | Target |
| :--- | :--- |
| **Efisiensi Penambahan Surat Baru** | Penambahan 1 jenis surat baru (dari 9 menuju 30+ surat) dapat diselesaikan oleh Superadmin melalui Custom Form & Custom Database dalam **< 15 menit** tanpa deploy ulang skrip terpisah. |
| **Sentralisasi Master Data** | 100% data master (Prodi, Kaprodi, Dosen, Wilayah, Semester, dan Custom Master) dikelola di satu sumber tunggal (*Single Source of Truth*). |
| **Kecepatan Penerbitan Surat** | Surat tanpa validasi terbit & terkirim email dalam **< 15 detik** setelah submit; surat dengan validasi terbit dalam **< 15 detik** setelah klik *Setujui*. |
| **Kerapihan Arsip Google Drive** | 100% pengajuan yang terbit (atau tersubmit) memiliki **1 subfolder khusus** yang memuat seluruh file upload pemohon dan PDF surat tergenerate. |
| **Akurasi Nomor Induk Surat** | 0% duplikasi nomor surat global antar 30 jenis surat melalui mekanisme penguncian atomik (`LockService`). |

---

## 2. Audit Sistem Eksisting (As-Is) dari Isi Folder Workspace

Berdasarkan penelusuran langsung seluruh berkas di folder `Persuratan Digital FITK`, berikut adalah pemetaan sistem lama dan temuan teknis yang wajib diselesaikan pada aplikasi baru.

### 2.1. Inventaris Aset Root Workspace
1. **`0 - Nomor Induk Surat & Validator Surat.xlsx`**
   - **`Config`:** Memetakan 9 jenis surat, kode singkatan (`SKAK`, `SKL`, `SKAO`, `SKB`, `SR`, `SKT`, `SB`, `SIP-Individu`, `SIP-Kelompok`), flag `Validasi` (`Ya` untuk 6 surat dekanat/TU, `Tidak` untuk 3 surat prodi), pemetaan kolom spreadsheet (`colPemohon`, `colAjuan`, `colStatus`, `colNomor`, `colTanggal`, `colBulan`, `colTahun`, `colStatusInduk`, `colLink`, `colLinkPdf`, `colLinkSurat`), dan URL Web App GAS yang berbeda-beda untuk tiap surat.
   - **`Nomor Induk Surat`:** Buku induk penomoran global lintas seluruh jenis surat (tercatat nomor urut `202` sebagai baseline hingga `227`). Menunjukkan bahwa **penomoran surat di FITK bersifat terpusat dan berurutan global**, bukan terpisah per surat.
   - **9 Sheet Validator (`IMPORTRANGE`):** Menarik data pengajuan dari 9 spreadsheet form terpisah agar tim akademik dapat mengubah `Status Verifikasi` (`Menunggu Verifikasi`, `Diterima`, `Revisi`, `Ditolak`) dan `Status Surat` (`Menunggu Verifikasi`, `Proses Cetak`, `Surat Terbit`, `Silahkan Revisi`, `Ditolak`) dari satu workbook.
2. **`Master Program Studi.xlsx`**
   - Berisi 18 Program Studi FITK: 12 prodi `S1` (PAI, PBA, PBI, PMAT, PBIO, PKIM, PFIS, MP, PBSI, PIPS, PGMI, PIAUD), 4 prodi `S2` (MPAI, MPBA, MPBI, MMPI), 1 prodi `S3` (DPAI), dan 1 `Profesi` (PPG).
3. **`Master Wilayah.xlsx`**
   - Berisi 83.762 baris data administratif Indonesia: 38 Provinsi, 514 Kabupaten/Kota, 6.917 Kecamatan, dan seluruh Kelurahan/Desa beserta ID kode wilayah (`11.01.01.2002`, dst.).
4. **`3 Logo Kemenag, UIN, FITK.png`**
   - Berkas aset logo resmi Kementerian Agama ("Ikhlas Beramal"), UIN, dan FITK UIN Jakarta untuk kebutuhan kop/branding.

### 2.2. Inventaris 9 Jenis Surat Eksisting
| No | Kode | Jenis Surat | Validasi Eksisting | Penandatangan pada Template `.docx` | Desain Visual PDF & Lampiran Khusus |
| :-: | :--- | :--- | :---: | :--- | :--- |
| 1 | `SKAK` | **Surat Keterangan Aktif Kuliah** | `Ya` | a.n. Dekan, **Kabag TU FITK** (`Imam Thobroni, S.E.`, NIP `19730605199803 1 001`) | Header Kop + Garis Biru + **Blok Corner Ribbon Biru** bawah kanan + Stempel & TTD Biru + QR Code. Upload: Bukti Bayar UKT. |
| 2 | `SKL` | **Surat Keterangan Lulus Kuliah** | `Ya` | a.n. Dekan, **Wakil Dekan Bidang Akademik** (`Dr. Yanti Herlanti, M.Pd.`, NIP `19710119 200801 2 010`) | Header Kop + **Blok Corner Ribbon Biru** bawah kanan + Stempel Ungu & TTD Hitam + QR Code. Memakai **Master Wilayah** (Alamat lengkap, RT/RW, Provinsi–Kode Pos) + Tanggal Lulus, IPK, Predikat. Klausul berlaku 30 hari. Upload 3 file: Berita Acara Ujian, Lembar Pengesahan, Bukti UKT. |
| 3 | `SKAO` | **Surat Keterangan Aktif Organisasi** | `Ya` | a.n. Dekan, **Wakil Dekan Bidang Kemahasiswaan, Alumni dan Kerjasama** (`Salamah Agung, M.A., Ph.D.`, NIP `19790624 200604 2 002`) | Header Kop + Footer 5 Logo Akreditasi + QR Code (tanpa gambar stempel/TTD di template). Ada field tambahan `Organisasi`. Upload 2 file: Bukti UKT & Bukti Keikutsertaan Organisasi. |
| 4 | `SKB` | **Surat Kelakuan Baik** | `Ya` | a.n. Dekan, **Wakil Dekan Bidang Kemahasiswaan, Alumni dan Kerjasama** (`Salamah Agung, M.A., Ph.D.`) | Header Kop + Stempel Ungu & TTD Hitam + QR Code. Upload: Bukti Bayar UKT. *(Bug lama: muncul Page 2 kosong pada PDF)*. |
| 5 | `SR` | **Surat Rekomendasi** | `Ya` | **Wakil Dekan Bidang Kemahasiswaan, Alumni dan Kerjasama** (`Salamah Agung, M.A., Ph.D.`, Pembina TK. IV/a) | Pejabat disebut dua kali (blok "Yang bertanda tangan" atas + blok TTD bawah dengan stempel & TTD) + QR Code. Upload: Bukti Bayar UKT. |
| 6 | `SKT` | **Surat Keterangan** | `Ya` | a.n. Dekan, **Kabag TU FITK** (`Imam Thobroni, S.E.`) | Header Kop + Stempel Biru & TTD Biru + QR Code. Upload: Bukti Bayar UKT. *(Bug lama: typo dua titik `{{Keperluan Surat}}..` pada template)*. |
| 7 | `SB` | **Surat Bimbingan** (`Skripsi/Tesis/Disertasi/TA`) | `Tidak` | a.n. Dekan, **Ketua Program Studi** dinamis (`{{Program Studi}}`, `{{Nama Kaprodi}}`, `NIP. {{NIP Kaprodi}}`) | Tanpa gambar stempel/TTD (QR Code saja). Memakai `Master Dosen` (199 dosen untuk Pembimbing 1 & 2), `Master Kaprodi` (18 kaprodi), dan `Master Bimbingan dan Lampiran`. Tanpa upload file. |
| 8 | `SIP-Individu` | **Surat Izin Penelitian (Individu)** | `Tidak` | a.n. Dekan, **Ketua Program Studi** dinamis (`{{Program Studi}}`, `{{Nama Kaprodi}}`, `NIP. {{NIP Kaprodi}}`) | Tanpa gambar stempel/TTD (QR Code saja). Input `Pimpinan Instansi`, `Jenis Penelitian`, `Judul Penelitian`, `Lampiran`. Tanpa upload file. |
| 9 | `SIP-Kelompok` | **Surat Izin Penelitian (Kelompok)** | `Tidak` | a.n. Dekan, **Ketua Program Studi** dinamis (`{{Program Studi}}`, `{{Nama Kaprodi}}`, `NIP. {{NIP Kaprodi}}`) | 2 Halaman: Hal. 1 surat pengantar + QR Code; Hal. 2 Lampiran daftar anggota menggunakan placeholder **`{{Tabel Anggota}}`** yang diambil dari sheet `Data Lampiran` (`No`, `Nama Mahasiswa`, `NIM`, `Jenjang - Program Studi`, `Semester`, `Jabatan`). |

### 2.3. Temuan Masalah Teknis pada Berkas Lama yang Harus Diperbaiki
1. **Ketidaksinkronan Sheet `Pengaturan`:** Sheet `Pengaturan` di mayoritas file `.xlsx` masih berisi konfigurasi default milik SKAK (`Email Aktif` s.d. `Bukti Bayar UKT`) dan belum mencerminkan field sesungguhnya pada SKL, SB, maupun SIP. Pada aplikasi baru, **`Custom Form` menjadi satu-satunya sumber kebenaran (*single source of truth*)** yang langsung menggerakkan tampilan form user, validasi backend, kolom database sheet, dan pemetaan placeholder template.
2. **Format Penomoran Surat Tidak Seragam:** Pada contoh PDF, `SKAK` memakai bulan Romawi (`B-203/F1/KM.01.3/IX/2026`), sedangkan `SKL`, `SKAO`, `SKB`, `SR`, `SKT`, `SB`, dan `SIP` memakai angka (`09`, `10`, `11`). Sistem baru wajib menyediakan token format nomor dinamis seperti `{{Bulan_Romawi}}` dan `{{Bulan_Angka}}` yang konsisten.
3. **Format Penulisan Program Studi Berbeda:** Pada `SKAK/SKL/SKAO/SKB/SR/SKT`, nama prodi berformat huruf kapital + singkatan (`PENDIDIKAN GURU MADRASAH IBTIDAIYAH (PGMI)`), sedangkan pada `SB/SIP` berformat Title Case tanpa singkatan (`Pendidikan Guru Madrasah Ibtidaiyah`). Sistem baru menyatukan di satu `Master Prodi` dengan atribut terpisah (`jenjang`, `nama_prodi`, `singkatan`, `nama_prodi_lengkap`, `id_kaprodi`) dan transformasi huruf yang bisa dipilih per field.
4. **Bug Lampiran Tabel Kelompok (`SIP-Kelompok`):** Pada PDF `SIP (Individu)-1606822014-001` di folder Kelompok, baris ke-2 tabel anggota tertulis `S1 - Magister Manajemen Pendidikan Islam` karena `Jenjang` pada `Data Lampiran` kosong/ter-hardcode. Pada sistem baru, **`Form Kolom` (Tabel Berulang)** harus menyimpan nilai `Jenjang` dan `Program Studi` secara terstruktur per baris anggota.
5. **Struktur Penyimpanan Drive Terpecah:** Di sistem lama, folder upload (`BUKTI AIS`, `UPLOAD BERITA ACARA`, dll.) terpisah dari folder hasil PDF (`PDF SURAT...`) dengan nama file flat. Sistem baru mewajibkan pembuatan **Subfolder Khusus per Surat/Pengajuan** di bawah **Folder Besar** agar seluruh lampiran user dan PDF hasil generate berada dalam satu folder yang rapi.
6. **Ketiadaan Alur Akun, Verifikasi Prodi, dan Pengaturan Warna Surat:** Aplikasi baru perlu menambahkan manajemen akun & reset password, routing verifikator Prodi otomatis dari Master Kaprodi/Prodi, serta konfigurasi warna per surat (mendukung perbedaan visual seperti aksen biru/hijau/netral atau variasi tematik tiap jenis surat).

---

## 3. Arsitektur Sistem & Strategi Google Apps Script

### 3.1. Prinsip Arsitektur (Single Dynamic Engine)
Alih-alih membuat 30 proyek Google Apps Script terpisah, sistem menggunakan **1 (satu) aplikasi terpusat** (*Monolithic Modular Web App* pada Google Apps Script + HTML5/Tailwind/JS Frontend via `HtmlService` atau SPA terhubung ke GAS Web App API):
- **Frontend SPA (Single Page Application):** Disajikan melalui `doGet(e)` GAS (atau hosted static frontend yang memanggil GAS `doPost` JSON API/Web App). Seluruh halaman (*Portal User*, *Tracking*, *View Surat Online*, *Panel Verifikator*, dan *Panel Superadmin*) dirender dinamis berdasarkan konfigurasi JSON dari database.
- **Backend Engine (GAS `.gs` Modules):**
  - `AuthService.gs`: Registrasi, login, hashing password, manajemen sesi/token, dan alur reset password.
  - `MasterDataService.gs`: CRUD Master Data dinamis + cache cepat (termasuk penanganan *Master Wilayah* 83.762 baris).
  - `FormEngineService.gs`: Membaca definisi Custom Form, validasi sisi server, memproses payload form teks + tabel kolom + unggahan file base64/multipart ke Google Drive.
  - `WorkflowService.gs`: Routing otomatis ke Auto-Approve / Verifikator Akademik / Verifikator Prodi, state machine status, penguncian nomor induk surat (`LockService`).
  - `DocumentGeneratorService.gs`: Mail merge Google Docs / HTML-to-PDF, penyisipan tabel dinamis, QR Code, stempel/TTD, pewarnaan aksen surat, pembuatan subfolder Drive, dan ekspor PDF.
  - `NotificationService.gs`: Render template email dinamis & pengiriman email via `MailApp`/`GmailApp` + pencatatan log pengiriman.

### 3.2. Arsitektur Penyimpanan Google Sheets (Multi-Spreadsheet Sharding)
Untuk menghindari batas maksimal **10.000.000 sel per Spreadsheet** dan menjaga waktu baca-tulis GAS tetap cepat (< 1–2 detik per request), database dipecah secara logis menjadi beberapa Spreadsheet di dalam satu **Folder Besar Database Sistem**:

1. **`DB_01_Core_System` (Spreadsheet Inti Sistem)**
   - `Users`: Data seluruh akun pengguna, verifikator, kaprodi, dan superadmin.
   - `Roles`: Definisi role & matriks izin (*permissions*).
   - `Password_Reset_Tokens`: Token OTP/reset password beserta waktu kedaluwarsa.
   - `Letter_Types`: Konfigurasi induk semua jenis surat (target 30+ surat), pengaturan validasi, routing verifikator, warna surat, template, dan target Folder Besar Drive.
   - `Form_Fields`: Definisi setiap field pada Custom Form tiap surat (urutan, tipe, ketentuan huruf, rule angka, dropdown, opsi "Lainnya", ekstensi/size upload, mapping placeholder).
   - `Form_Column_Schemas`: Definisi sub-kolom untuk field bertipe `Form Kolom / Tabel Kelompok`.
   - `Email_Templates`: Template subjek dan isi email per jenis surat (atau global fallback) untuk status `Diterima`, `Revisi`, `Ditolak`, dan `Reset Password`.
   - `App_Settings`: Konfigurasi global (nama instansi, URL base Web App untuk QR, folder besar default, tahun akademik aktif, kop surat default).
2. **`DB_02_Master_Data` (Spreadsheet Master Data Terpadu — kecuali Wilayah)**
   - `Master_Prodi`: Daftar Jenjang, Nama Prodi, Singkatan, Kode Prodi, ID Kaprodi terkait, Email Verifikator Prodi.
   - `Master_Kaprodi`: Nama Kaprodi, NIP/NRP, Jabatan/Tugas Tambahan, Email, ID Akun User.
   - `Master_Dosen`: Daftar pegawai/dosen FITK (Nama, Status, Kategori, Jenis Kepegawaian).
   - `Master_Pejabat`: Penandatangan tingkat Fakultas (Dekan, WD1, WD2, WD3, Kabag TU), NIP, Pangkat/Gol, URL/File ID TTD & Stempel.
   - `Master_Semester` & `Master_Jenis_Lampiran` (Skripsi/Tesis/Disertasi/Penelitian beserta jumlah lampiran).
   - `Custom_Master_Registry` + **Sheet-sheet Custom Master dinamis** yang dibuat Superadmin lewat menu *Custom Database* (misal: `Master_Organisasi`, `Master_Tahun_Akademik`, `Master_Jenis_Beasiswa`, dll.).
3. **`DB_03_Master_Wilayah` (Spreadsheet Khusus Wilayah Indonesia)**
   - Dipisahkan khusus karena berisi **83.762 baris** (~670.096 sel).
   - **Optimasi Kinerja Krusial:** Aplikasi **tidak** membaca 83.762 baris langsung ke browser setiap kali form dibuka. Saat Master Wilayah diperbarui di *Custom Database*, sistem meng-compile indeks berjenjang menjadi file JSON terstruktur di Google Drive (mis. `wilayah_provinsi.json`, `wilayah_kabupaten_by_prov.json`, dan chunk `wilayah_kec_kel_by_kab_{id_kab}.json`) dan menyimpannya di `CacheService` GAS untuk level atas, sehingga dropdown bertingkat (*cascade*) di form berjalan **instan (< 300 ms)**!
4. **`DB_04_Transactions` (Spreadsheet Transaksi Pengajuan & Nomor Induk)**
   - `Nomor_Induk_Surat`: Buku besar nomor surat global lintas semua jenis surat (pengganti `0 - Nomor Induk Surat & Validator Surat.xlsx`).
   - `Submissions`: Tabel utama seluruh pengajuan surat dari semua jenis surat (menyimpan kolom standar terindeks seperti `submission_id`, `nomor_ajuan`, `letter_type_id`, `user_id`, `email_pemohon`, `nama_pemohon`, `nim`, `prodi_id`, `status_verifikasi`, `status_surat`, `assigned_verifier_type`, `assigned_prodi_id`, `nomor_surat`, `tanggal_surat`, `subfolder_drive_id`, `pdf_file_id`, `pdf_url`, `qr_url`, `catatan`, serta `payload_json` berisi seluruh jawaban dinamis user).
   - `Submission_Table_Rows`: Penyimpanan terstruktur untuk inputan `Form Kolom` (seperti daftar anggota kelompok pada SIP-Kelompok), terhubung via `submission_id`.
   - `Submission_Files`: Daftar seluruh file upload per pengajuan (`submission_id`, `field_id`, `file_name`, `drive_file_id`, `drive_url`, `mime_type`, `size_bytes`).
   - *Catatan Skala:* Selain sheet terpadu `Submissions`, sistem dapat menyediakan **Sheet Ledger / Export Otomatis per Jenis Surat** (atau sinkronisasi baris ke tab khusus per jenis surat jika staf TU tetap membutuhkan tampilan tabel spreadsheet datar per jenis surat seperti di berkas lama).
5. **`DB_05_Logs` (Spreadsheet Audit & Notifikasi)**
   - `Email_Logs`: Riwayat lengkap status pengiriman email (waktu, tujuan, jenis trigger, status sukses/gagal).
   - `Activity_Logs`: Jejak audit login, perubahan status oleh verifikator/admin, reset password, dan perubahan konfigurasi oleh Superadmin.

### 3.3. Struktur Hierarki Folder Google Drive ("Folder Besar & Auto-Subfolder")
Sesuai kebutuhan pengguna mengenai pengelolaan **Folder Besar** dan pembuatan **Subfolder Otomatis** untuk setiap surat yang dibuat/jadi:

```text
📁 [FOLDER BESAR UTAMA] Persuratan Digital FITK (Root Drive Folder ID di App_Settings)
 ├── 📁 _SYSTEM_TEMPLATES/
 │    ├── 📁 Template_Surat_Docs/          (File Google Docs / .docx hasil upload admin)
 │    ├── 📁 Aset_Logo_Kop_Stempel_TTD/    (3 Logo Kemenag-UIN-FITK, Stempel, TTD Pejabat)
 │    └── 📁 Cache_Master_JSON/            (JSON Cache Master Wilayah & Master Data)
 │
 └── 📁 [FOLDER BESAR SURAT] (Dapat dikonfigurasi per Jenis Surat atau Global per Tahun)
      └── 📁 {Kode_Jenis_Surat} - {Nama_Jenis_Surat}/          (contoh: SKL - Surat Keterangan Lulus)
           └── 📁 {Tahun} - {Bulan}/                           (opsional pengelompokan periode, mis. 2026-09)
                └── 📁 {Nomor_Ajuan} - {Nama_Pemohon}/         (SUBFOLDER OTOMATIS PER SURAT!)
                     ├── 📄 BuktiUKT_{NIM}_{Timestamp}.png      (File Upload 1 dari User)
                     ├── 📄 BeritaAcara_{NIM}_{Timestamp}.pdf   (File Upload 2 dari User)
                     ├── 📄 LembarPengesahan_{NIM}_{TS}.pdf     (File Upload 3 dari User)
                     └── 📑 {Nama_Surat} - {Nama_Pemohon} - {Nomor_Ajuan}.pdf   (Hasil Generate PDF Resmi)
```

**Aturan Pembuatan Subfolder Otomatis:**
- Nama subfolder mengikuti pola yang dapat dikonfigurasi (default: `{Nomor_Ajuan} - {Nama_Pemohon}`).
- **Jika surat membutuhkan validasi:**
  - Opsi A (Disarankan agar upload langsung terkelompok): Saat user submit, file upload ditampung di subfolder pengajuan berstatus *Pending* (atau folder staging), dan ketika surat **Disetujui & PDF Selesai Digenerate**, folder dipastikan final dan diisi file PDF resmi sehingga seluruh berkas pengajuan + PDF menyatu di **1 subfolder** tersebut.
  - Opsi B (Sesuai kalimat *"membuat subfoldernya sendiri jika sudah jadi"*): Saat user submit, berkas masuk ke folder staging sementara `_Staging/{Nomor_Ajuan}/`; begitu verifikator menyetujui dan surat **sudah jadi (terbit)**, sistem membuat subfolder final di folder besar tujuan dan memindahkan semua file upload user + menyimpan PDF hasil generate ke dalam subfolder baru tersebut. (Jika pengajuan ditolak, file staging dapat dibersihkan/diarsipkan di `_Rejected/`).
- Link folder (`subfolder_drive_url`) dicatat di database sehingga Verifikator & Superadmin dapat membuka satu folder berisi semua dokumen terkait pengajuan tersebut dalam 1 klik.

### 3.4. Penanganan Limitasi Google Apps Script & Google Workspace
1. **Concurreny Penomoran Surat (`LockService`):** Menggunakan `LockService.getScriptLock().waitLock(30000)` sebelum membaca nomor urut terakhir di `Nomor_Induk_Surat` + 1 dan menulis baris baru, menjamin tidak ada dua surat yang mendapat nomor kembar saat beberapa verifikator atau auto-approve berjalan bersamaan.
2. **Batas Eksekusi & Payload Upload:**
   - GAS memiliki batas eksekusi 6 menit (30 detik untuk Web App tertentu / batas ukuran POST ~50 MB). Upload file dari browser dikonversi atau diunggah bertahap (*chunked* / direct upload ke endpoint GAS dengan batas aman per file yang ditetapkan admin, mis. maks 5–10 MB per file).
3. **Kuota Pengiriman Email:**
   - Akun Gmail personal (`@gmail.com`) dibatasi **100 penerima/hari**, sedangkan akun Google Workspace institusi (`@apps.uinjkt.ac.id`, mis. `fitk@apps.uinjkt.ac.id`) mendukung hingga **1.500 email/hari**. Sistem harus menyediakan antrean email (*Email Queue*) dengan retry otomatis dan indikator sisa kuota harian (`MailApp.getRemainingDailyQuota()`) di dashboard Superadmin.
4. **Keamanan Link View Surat Online:**
   - Halaman *View Surat Online* tidak hanya mengandalkan `?page=surat&no=SKAK-1606822015-001` yang mudah ditebak, tetapi disarankan menambahkan parameter token verifikasi kriptografis singkat (`&sig=...` berbasis HMAC/SHA-256) di URL QR Code agar tidak mudah di-enumerate secara acak, sambil tetap mendukung pencarian manual di halaman *Tracking* menggunakan Nomor Ajuan.

---

## 4. Peran Pengguna (RBAC) & Manajemen Akun

### 4.1. Daftar Peran (Roles)
| Role | Kode Role | Deskripsi Tugas | Akses Halaman Utama |
| :--- | :--- | :--- | :--- |
| **Superadmin** | `SUPERADMIN` | Pengelola penuh sistem: mengatur role/user, master database, template surat & email, form builder, folder Drive, warna surat, serta memiliki seluruh hak akses verifikator. | Semua Modul Admin + Panel Verifikator + Tracking + View Surat + Portal User |
| **Verifikator Akademik / TU** | `VERIFIER_AKADEMIK` | Petugas layanan akademik/kemahasiswaan tingkat fakultas yang memverifikasi surat-surat yang diarahkan ke Verifikator Fakultas (`SKAK`, `SKL`, `SKAO`, `SKB`, `SR`, `SKT`, dll.). | Dashboard Verifikator (hanya jenis surat yang ditugaskan kepadanya), Tracking, View Surat |
| **Verifikator Prodi (Kaprodi / Admin Prodi)** | `VERIFIER_PRODI` | Ketua Program Studi atau staf Prodi yang ditugaskan memverifikasi surat tingkat Prodi (`SB`, `SIP-Individu`, `SIP-Kelompok`, dll.) **khusus untuk Program Studi miliknya** sesuai pemetaan di Master Prodi/Kaprodi. | Dashboard Verifikator (terfilter otomatis per Prodi), Tracking, View Surat |
| **Pengguna Umum (Pemohon)** | `USER` | Mahasiswa / Civitas akademika yang memiliki akun untuk mengajukan surat, mengunggah persyaratan, merevisi ajuan, dan mengunduh surat terbit. | Portal Pengajuan Surat, Riwayat Surat Saya, Profil & Ubah Password, Tracking, View Surat |
| **Publik (Tanpa Login)** | `PUBLIC` | Pihak luar/instansi penerima surat atau pemohon yang hanya ingin mengecek keabsahan QR surat atau melacak status nomor ajuan. | Halaman View Surat Online (via QR) & Halaman Tracking Surat (data publik terbatas) |

*(Superadmin juga dapat membuat role kustom baru di menu **Role & Pengguna**, misalnya `VERIFIER_KEMAHASISWAAN`, `VERIFIER_KEUANGAN`, atau `DEKANAT_MONITORING` dengan mencentang permission granular).*

### 4.2. Matriks Hak Akses (RBAC Matrix)
| Fitur / Modul | `SUPERADMIN` | `VERIFIER_AKADEMIK` | `VERIFIER_PRODI` | `USER` | `PUBLIC` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Login, Logout, Profil, Ubah Password | ✅ | ✅ | ✅ | ✅ | ❌ |
| Registrasi Akun & Reset Password | ✅ (kelola) | ✅ (reset sendiri) | ✅ (reset sendiri) | ✅ | ✅ (halaman reset) |
| Mengajukan Surat & Revisi Ajuan Sendiri | ✅ | ✅ (opsional) | ✅ (opsional) | ✅ | ❌ |
| Melihat Riwayat Pengajuan Sendiri | ✅ | ✅ (milik sendiri) | ✅ (milik sendiri) | ✅ | ❌ |
| Tracking Status Surat (by Nomor Ajuan) | ✅ | ✅ | ✅ | ✅ | ✅ (data non-sensitif) |
| View Surat Online HTML (Scan QR Code) | ✅ | ✅ | ✅ | ✅ | ✅ |
| Melihat Antrean Verifikasi Surat | ✅ (Semua) | ✅ (Sesuai Scope Surat) | ✅ (Sesuai Prodi) | ❌ | ❌ |
| Aksi Verifikasi (`Diterima`, `Revisi`, `Ditolak`) | ✅ | ✅ (Sesuai Scope Surat) | ✅ (Sesuai Prodi) | ❌ | ❌ |
| Kelola Role & Pengguna | ✅ | ❌ | ❌ | ❌ | ❌ |
| Kelola Custom Database & Template | ✅ | ❌ | ❌ | ❌ | ❌ |
| Kelola Custom Form & Letter Builder | ✅ | ❌ | ❌ | ❌ | ❌ |
| Pengaturan Folder Besar, Warna Surat, Audit Log | ✅ | ❌ | ❌ | ❌ | ❌ |

### 4.3. Sistem Akun & Alur Reset Password
1. **Registrasi Pengguna Umum:**
   - Input: `Nama Lengkap`, `NIM / NIP / ID Pengguna`, `Email Aktif` (validasi format email, opsi pembatasan atau prioritas domain `@mhs.uinjkt.ac.id` / umum), `Jenjang & Program Studi` (dari Master Prodi), `No. WhatsApp`, `Password`, dan `Konfirmasi Password`.
   - Verifikasi email awal melalui tautan aktivasi atau kode OTP 6 digit yang dikirim via email GAS (`MailApp`) untuk memastikan alamat email valid dan aktif (karena hasil PDF surat akan dikirimkan ke email tersebut).
2. **Keamanan Password:**
   - Password tidak pernah disimpan dalam bentuk plain-text di Google Sheets; disimpan menggunakan hash kriptografis (`SHA-256` dengan *unique per-user random salt* atau iterasi PBKDF2 di GAS).
   - Kebijakan password minimal 8 karakter dengan kombinasi huruf dan angka.
3. **Alur Reset Password (Mandiri & Oleh Admin):**
   - **Mandiri (Lupa Password):**
     1. Pengguna klik *"Lupa Password?"* pada halaman Login dan memasukkan Email terdaftar (atau NIM + Email).
     2. Sistem memvalidasi kecocokan akun, lalu membuat token unik acak (atau OTP 6 digit) dengan masa berlaku **15 menit** (tersimpan dalam bentuk hash di sheet `Password_Reset_Tokens`, sekali pakai).
     3. Backend GAS mengirim email berisi tautan reset password (`?page=reset-password&token=...`) ke email pengguna.
     4. Pengguna membuka tautan, memasukkan password baru + konfirmasi, token ditandai `USED`, seluruh sesi aktif sebelumnya di-invalidate, dan pengguna diarahkan kembali ke halaman Login.
   - **Oleh Superadmin:** Superadmin dapat menekan tombol *"Kirim Link Reset Password"* atau *"Reset Password Sementara"* untuk akun pengguna mana pun di menu Role & Pengguna.

---

## 5. Alur Kerja End-to-End (Workflow & State Machine)

### 5.1. Diagram Alur Sistem Persuratan
```mermaid
flowchart TD
    A["Pengguna Umum Login"] --> B["Pilih Jenis Surat & Isi Custom Form"]
    B --> C{"Validasi Input Frontend & Backend"}
    C -- "Gagal" --> B
    C -- "Lolos" --> D["Simpan Data Pengajuan & File Upload Staging + Generate Nomor Ajuan"]
    D --> E{"Ceklis 'Membutuhkan Validasi' aktif?"}
    
    E -- "TIDAK (Auto-Approve)" --> K["LockService: Ambil Nomor Induk Surat Global"]
    
    E -- "YA" --> F{"Tipe Verifikator pada Surat?"}
    F -- "Verifikator Akademik / TU" --> G["Masuk Antrean Verifikator Akademik & Panel Admin"]
    F -- "Verifikator Prodi" --> H["Lookup Prodi dari Master Prodi/Kaprodi -> Masuk Antrean Prodi Terkait & Admin"]
    F -- "Berjenjang (Prodi -> Akademik)" --> H1["Tahap 1: Verifikator Prodi -> Tahap 2: Verifikator Akademik"]
    
    G --> I{"Keputusan Verifikator / Admin"}
    H --> I
    H1 --> I
    
    I -- "Ditolak (+ Catatan Wajib)" --> J1["Update Status: Ditolak -> Kirim Email Penolakan ke User"]
    I -- "Revisi (+ Catatan Wajib)" --> J2["Update Status: Silahkan Revisi -> Kirim Email Link Perbaikan ke User"]
    J2 --> J3["User Login & Perbaiki Data/Upload -> Submit Ulang"] --> F
    
    I -- "Diterima" --> K
    
    K --> L["Generate Dokumen (Mail Merge Template + Warna Surat + Tabel + QR Code + TTD/Stempel)"]
    L --> M["Export ke PDF & Buat Subfolder Khusus di Folder Besar Drive"]
    M --> N["Simpan Seluruh File Upload User + PDF Surat ke Subfolder"]
    N --> O["Update Database & Nomor Induk Surat (Status: Surat Terbit)"]
    O --> P["Kirim Email Notifikasi ke User (Link PDF & Link View Surat)"]
    P --> Q["Publik Scan QR pada PDF -> Buka Halaman HTML View Surat Online"]
```

### 5.2. State Machine Status Pengajuan & Status Surat
Untuk menjaga konsistensi dengan kolom validator pada sistem eksisting (`Status Verifikasi` dan `Status Surat`), status didefinisikan secara jelas sebagai berikut:

| `Status Verifikasi` | `Status Surat` | Arti & Pemicu | Notifikasi Email ke User |
| :--- | :--- | :--- | :---: |
| `Menunggu Verifikasi Prodi` | `Menunggu Verifikasi` | Pengajuan baru untuk surat dengan routing Prodi/Berjenjang | Opsional (Bukti Ajuan Diterima Sistem) + Email alert ke Verifikator Prodi |
| `Menunggu Verifikasi` | `Menunggu Verifikasi` | Pengajuan baru untuk surat Verifikator Akademik atau lolos tahap Prodi | Opsional (Bukti Ajuan Diterima Sistem) |
| `Revisi` | `Silahkan Revisi` | Verifikator meminta perbaikan data/dokumen dengan catatan wajib | **Wajib Terkirim** (Redaksi Revisi + Catatan + Link Revisi) |
| `Ditolak` | `Ditolak` | Verifikator menolak pengajuan dengan alasan wajib | **Wajib Terkirim** (Redaksi Penolakan + Catatan) |
| `Diterima` | `Proses Cetak` | Disetujui (atau auto-approve), sedang dalam antrean/eksekusi generate PDF | — (Transisional otomatis) |
| `Diterima` | `Surat Terbit` | Nomor surat terbit, PDF & subfolder selesai dibuat, siap diunduh & di-scan QR | **Wajib Terkirim** (Redaksi Terbit + Link PDF + Link View Surat) |

---

## 6. Spesifikasi Fungsional Detail per Halaman / Modul

### 6.1. Halaman Login, Registrasi & Reset Password
- **Fitur:**
  - Form Login (Email / NIM + Password, opsi *"Ingat Saya"*).
  - Form Registrasi Akun Pengguna Umum (hanya dapat mendaftar sebagai role `USER`).
  - Form Lupa Password & halaman Set Password Baru via token email.
  - Pengalihan otomatis setelah login sesuai role (`USER` → Katalog Surat, `VERIFIER_*` → Dashboard Verifikator, `SUPERADMIN` → Dashboard Superadmin).

### 6.2. Halaman Pengguna Umum (Portal Pengajuan Surat)
Prinsip desain: **"Laman user hanya mengisi isian yang sudah dibutuhkan"** — tampilan bersih, bebas dari kolom administratif internal (`Nomor Surat`, `Status Verifikasi`, `Tanggal Surat`, `Bulan`, `Tahun`, `Link PDF`), dan langsung memandu pemohon mengisi data yang dikonfigurasi Superadmin.
- **Dashboard & Katalog Surat:**
  - Daftar seluruh surat yang berstatus `Aktif` (dikelompokkan berdasarkan kategori, mis. *Surat Keterangan Kemahasiswaan*, *Surat Tugas Akhir & Bimbingan*, *Surat Izin Penelitian*, *Surat Akademik/Kelulusan*, dll.), lengkap dengan kotak pencarian dan keterangan persyaratan lampiran.
- **Halaman Form Pengajuan Dinamis:**
  - Auto-fill data identitas dasar dari profil akun (jika field tersebut bertipe auto-prefill dan tetap dapat diedit jika diizinkan, misalnya Nama, NIM, Email Aktif, Jenjang, Program Studi).
  - Merender secara dinamis seluruh field aktif dari `Custom Form`:
    - **Input Teks Biasa** (otomatis menerapkan transformasi huruf *real-time* atau saat blur/submit, mis. auto-UPPERCASE pada Nama, validasi angka murni + min/max digit pada NIM/Kode Pos/RT/RW).
    - **Input Teks Panjang** (textarea untuk alamat/judul/uraian).
    - **Input Pilihan** (Dropdown, Radio Single Choice, Checkbox Multiple Choice — termasuk **Cascade Dropdown** untuk `Jenjang → Program Studi` dan `Provinsi → Kab/Kota → Kecamatan → Kelurahan`, serta input teks tambahan otomatis muncul jika opsi `"Lainnya"` dipilih).
    - **Input Form Kolom / Tabel Berulang** (mis. Anggota Kelompok Penelitian: tombol `+ Tambah Baris`, hapus baris, validasi setiap sel kolom sesuai rule-nya).
    - **Input Upload Berkas** (menampilkan info ekstensi yang diizinkan seperti `.pdf, .png, .jpg` dan batas ukuran maksimal seperti `Maks. 2 MB`, preview nama/thumbnail file sebelum submit, dan progress bar unggah).
- **Mode Perbaikan / Revisi:**
  - Jika pengajuan berstatus `Silahkan Revisi`, user melihat banner catatan revisi dari verifikator di bagian atas form, seluruh isian lama terisi kembali, dan user dapat memperbaiki field atau mengunggah ulang file yang salah, lalu klik *"Kirim Perbaikan"* (`Sinyal Revisi` tercatat dan status kembali ke antrean verifikator).
- **Halaman Riwayat Surat Saya:**
  - Tabel daftar pengajuan milik user yang login beserta Nomor Ajuan, Tanggal Ajuan, Status Terkini, Catatan, tombol Revisi (jika status Revisi), tombol Lihat View Surat, dan tombol Unduh PDF (jika status `Surat Terbit`).

### 6.3. Halaman Tracking Surat
- **Akses:** Dapat diakses dari menu publik (tanpa login) maupun dari dalam portal user.
- **Mekanisme Pencarian:**
  - Cari berdasarkan **Nomor Ajuan** (mis. `SKAK-1606822015-001`) atau **Nomor Surat Resmi** (mis. `B-203/F1/KM.01.3/IX/2026`).
  - *(Privasi Publik)*: Untuk akses tanpa login via Tracking publik, informasi sensitif (seperti email pribadi, alamat detail rumah, atau file bukti bayar UKT) **disembunyikan**; yang ditampilkan hanya Nomor Ajuan, Jenis Surat, Inisial/Nama Pemohon, Program Studi, Timeline Progres Status, Catatan revisi/penolakan umum (opsional), dan Tanggal Terbit. Jika user sedang login sebagai pemilik surat/verifikator/admin, detail lengkap tampil.
- **Visualisasi Progres (Stepper Timeline):**
  1. `Pengajuan Diterima Sistem` (timestamp submit)
  2. `Verifikasi Prodi` (tampil jika surat memakai alur Prodi)
  3. `Verifikasi Akademik / TU` (tampil jika surat memakai verifikator)
  4. `Penerbitan Nomor & PDF`
  5. `Surat Terbit & Email Terkirim`

### 6.4. Halaman View Surat Online (HTML Online via Scan QR/Barcode)
Prinsip desain: Ketika QR Code/Barcode pada PDF surat dipindai menggunakan kamera HP, pengguna langsung diarahkan ke URL Web App (mis. `https://script.google.com/.../exec?page=surat&no=SKAK-1606822015-001&sig=xxxxx`) yang menampilkan halaman HTML online responsif.
- **Elemen Wajib pada Halaman View Surat Online:**
  1. **Header Institusi & Badge Keabsahan:** Logo UIN/FITK + status badge hijau **"DOKUMEN ASLI & TERVERIFIKASI"** (jika `Surat Terbit`) atau status kuning **"MASA BERLAKU HABIS"** (khusus surat dengan batas masa berlaku, seperti SKL 30 hari) atau merah **"DOKUMEN TIDAK VALID / DIBATALKAN"**.
  2. **Identitas Surat:** Jenis Surat, Nomor Surat Lengkap (`B-203/F1/KM.01.3/IX/2026`), Nomor Ajuan (`SKAK-1606822015-001`), Tanggal Terbit.
  3. **Ringkasan Isi Surat (HTML Mirror):** Menampilkan seluruh poin isi surat sebagaimana tercetak pada PDF (Nama, NIM, Tempat/Tgl Lahir, Program Studi, Keperluan/Judul, hingga tabel anggota kelompok jika surat kelompok) dengan tata letak bersih dan *mobile-friendly*.
  4. **Informasi Penandatangan:** Nama Pejabat Penandatangan (Dekan/WD1/WD3/Kabag TU/Kaprodi), Jabatan, NIP, serta keterangan penandatanganan elektronik/QR.
  5. **Aksi Dokumen:** Tombol *"Unduh / Lihat Salinan PDF Resmi"* (tergantung kebijakan privasi jenis surat yang diset admin: publik vs butuh verifikasi NIM) dan tombol *"Salin Tautan Verifikasi"*.

### 6.5. Halaman Verifikator (Verifikator Akademik & Verifikator Prodi)
Prinsip desain: **"Laman verifikator hanya menyajikan seluruh isian data yang diisi user untuk diverifikasi, dan setelah diverifikasi maka akan muncul email ke user"**.
- **Pemisahan Antrean Sesuai Pemetaan Awal Surat:**
  - **Verifikator Akademik:** Hanya melihat antrean surat yang di-setting `Membutuhkan Validasi = Ya` dan `Pihak Verifikator = Verifikator Akademik` (atau tahap 2 dari berjenjang), serta sesuai hak akses jenis surat yang diberikan Superadmin.
  - **Verifikator Prodi (Kaprodi/Admin Prodi):** Hanya melihat antrean surat yang di-setting `Pihak Verifikator = Verifikator Prodi` (atau tahap 1 dari berjenjang) **dan** kolom Program Studi pengajuan cocok dengan `Prodi` yang diampu oleh Verifikator Prodi tersebut (diambil dari relasi `Master Prodi` / `Master Kaprodi`!).
- **Daftar Antrean Verifikasi:**
  - Tab/Filter cepat: `Menunggu Verifikasi` (dengan badge jumlah), `Perlu Verifikasi Ulang (Hasil Revisi)`, `Revisi`, `Ditolak`, `Surat Terbit`, serta filter Jenis Surat, Prodi (untuk Akademik), Rentang Tanggal, dan pencarian Nama/NIM/Nomor Ajuan.
- **Panel Detail Verifikasi (Fokus Data User):**
  - Panel kiri: Seluruh data isian form user (ditampilkan dalam bentuk *Key-Value* yang rapi, termasuk tabel baris anggota untuk `Form Kolom`), terpisah bersih tanpa clutter field sistem.
  - Panel kanan: **Pratinjau Dokumen Upload** (PDF viewer embed / image preview langsung di modal/halaman tanpa harus bolak-balik tab Drive, plus tombol buka di tab baru).
  - Panel bawah (Aksi Verifikasi):
    - Pilihan Status Verifikasi:
      1. **`Terima & Terbitkan Surat` (`Diterima`)**: Catatan opsional. Saat diklik, tampil dialog konfirmasi; sistem langsung mengambil nomor urut induk global (`Nomor_Induk_Surat`), men-generate file PDF dari template + warna surat + QR, membuat/mengisi subfolder Drive, dan **mengirim email notifikasi `Diterima` ke email user** (dengan tautan PDF). Status di layar langsung berubah ke `Surat Terbit` dan menampilkan log `✅ Email terkirim @ ...`.
      2. **`Minta Revisi` (`Revisi`)**: **Kolom `Catatan` wajib diisi** (mis. *"Bukti bayar UKT tidak terbaca/terpotong, silakan unggah ulang"*). Sistem menyimpan status `Silahkan Revisi` dan **mengirim email notifikasi `Revisi` ke user** beserta catatan dan tautan perbaikan.
      3. **`Tolak Pengajuan` (`Ditolak`)**: **Kolom `Catatan` wajib diisi** (mis. *"NIM bukan mahasiswa aktif FITK"*). Sistem menyimpan status `Ditolak` dan **mengirim email notifikasi `Ditolak` ke user** beserta catatan penolakan.
  - Fitur Tambahan Verifikator:
    - Tombol **Preview Draft Surat** sebelum menekan *Terima & Terbitkan* untuk memastikan hasil *mail merge* tidak terpotong.
    - Tombol **Regenerate PDF / Kirim Ulang Email** jika terjadi gangguan jaringan saat terbit (menggunakan nomor surat yang sama, tanpa menambah nomor induk baru).

---

### 6.6. Halaman Superadmin (Panel Pusat Konfigurasi)
Superadmin memiliki 4 pilar modul utama ditambah Dashboard Ringkasan & Pengaturan Global:

#### Dashboard Ringkasan Superadmin
- Statistik real-time: Total ajuan hari ini/bulan ini, jumlah menunggu verifikasi, grafik distribusi per 30 jenis surat dan per Prodi, indikator nomor induk surat terakhir, serta sisa kuota email harian GAS.

#### Pilar 1: Role & Pengguna (`User & Role Management`)
- **Manajemen Role:**
  - Tambah/Edit/Nonaktifkan Role (`Superadmin`, `Verifikator Akademik`, `Verifikator Prodi`, `User`, atau Custom Role).
  - Konfigurasi Permission per Role: akses modul admin, akses verifikasi, daftar Jenis Surat yang boleh diverifikasi, dan cakupan Prodi.
- **Manajemen Pengguna:**
  - Tabel seluruh pengguna dengan filter Role, Prodi, Status (`Aktif`, `Belum Verifikasi Email`, `Dinonaktifkan`).
  - Tambah user manual, Import user massal (CSV/Excel untuk akun mahasiswa/dosen/kaprodi), Edit profil & role user.
  - **Sinkronisasi Verifikator Prodi:** Menghubungkan akun user dengan entri di `Master Prodi` / `Master Kaprodi` sehingga saat suatu surat dipetakan diverifikasi oleh Prodi, sistem tahu persis siapa verifikator Prodi tersebut.
  - Reset Password oleh admin (kirim email reset atau generate password sementara).

#### Pilar 2: Verifikator (Mirror Panel Verifikator di Admin)
- **Semua fitur Halaman Verifikator (Bagian 6.5) tersedia langsung di dalam menu Admin** tanpa harus berganti halaman/akun.
- **Perbedaan khusus di Admin:** Superadmin melihat **seluruh pengajuan dari semua jalur** (baik yang ditujukan ke Verifikator Akademik, Verifikator Prodi semua jurusan, maupun riwayat surat Auto-Approve), dan memiliki hak ekstra untuk *Reassign Verifikator*, *Batalkan/Revisi Surat yang Sudah Terbit*, atau *Hapus Data Uji Coba*.

#### Pilar 3: Custom Database (Master Data, Template Surat & Template Email)
Menu ini memungkinkan Superadmin mengelola seluruh sumber data referensi yang nantinya dapat dipilih sebagai sumber `Dropdown`, `Single Choice`, `Multiple Choice`, `Cascade`, maupun `Auto-Lookup` pada `Custom Form`.
1. **Master Data Bawaan (Pre-loaded dari Folder Eksisting):**
   - **Master Program Studi:** `id`, `jenjang` (`S1`/`S2`/`S3`/`Profesi`), `nama_prodi`, `singkatan` (PAI, PGMI, dll.), `nama_lengkap_prodi`, `id_kaprodi`, `email_verifikator_prodi`, `status`.
   - **Master Kaprodi:** `id`, `nama_kaprodi`, `nip_nrp`, `tugas_tambahan` (Ketua Program Studi ...), `id_prodi`, `email`, `id_user_verifikator`, `ttd_file_id` (opsional), `status`.
   - **Master Dosen / Pegawai:** `id`, `nama_pegawai`, `status` (`Aktif`, `Tugas Belajar`, dll.), `kategori` (`PNS`, `PPPK`, `Non-PNS`), `jenis_kepegawaian` (`PPPK Dosen`, `Non-PNS Dosen`, dll.).
   - **Master Pejabat Penandatangan (Dekanat/TU):** `id`, `jabatan` (Dekan, Wakil Dekan Bidang Akademik, Wakil Dekan Bidang Kemahasiswaan/Alumni/Kerjasama, Kabag TU FITK), `nama_pejabat`, `nip`, `pangkat_golongan`, `ttd_image_drive_id`, `stempel_image_drive_id`.
   - **Master Wilayah Indonesia:** 38 Provinsi → 514 Kab/Kota → 6.917 Kecamatan → 83.762 Kelurahan/Desa (kelola + tombol *"Rebuild JSON Cache"* agar form cascade selalu cepat dan terbaru).
   - **Master Semester & Master Lampiran/Jenis Karya:** `1 (Satu)` s.d. `14 (Empat Belas)`, serta pemetaan `Skripsi → 1 Lembar`, `Tesis → 1 Bendel`, `Disertasi`, `Penelitian`.
2. **Custom Master Builder (Buat Master Data Sendiri):**
   - Superadmin dapat menekan `+ Buat Master Data Baru` untuk membuat tabel master apa pun tanpa coding, contohnya: *Master Organisasi Mahasiswa FITK*, *Master Tahun Akademik*, *Master Jenis Beasiswa*, *Master Tujuan Instansi*, *Master Predikat Kelulusan*, dll.
   - Fitur per Master Data:
     - Definisi kolom master (mis. `Kode`, `Nama Item`, dan atribut tambahan seperti `Email`, `NIP`, `Keterangan` untuk *auto-fill* ke field lain!).
     - Tambah/Edit/Hapus baris data secara langsung di UI web atau **Import Massal (.xlsx / .csv)**.
     - Flag `Aktif/Nonaktif` per item.
3. **Manajemen Template Surat & Template Email:**
   - **Gudang Template Surat:** Upload file `.docx` (otomatis diupload & dikonversi ke Google Docs di folder `_SYSTEM_TEMPLATES/Template_Surat_Docs/`) atau tempel Link/ID Google Docs yang sudah ada. Sistem otomatis memindai seluruh tag placeholder `{{...}}` di dalam dokumen dan menampilkan daftarnya.
   - **Gudang Template Email:** Editor teks kaya/HTML untuk email `Diterima`, `Revisi`, dan `Ditolak` (dengan penyisipan variabel `{{Nama Lengkap}}`, `{{NIM}}`, `{{Nomor Ajuan}}`, `{{Nomor Surat}}`, `{{Link PDF}}`, `{{Link View Surat}}`, `{{Catatan}}`, `{{Link Revisi}}`), serta template email sistem (`Aktivasi Akun`, `Reset Password`, `Notifikasi Verifikator Baru`).

#### Pilar 4: Custom Form & Letter Builder (Inti Platform 30+ Surat)
Merupakan builder visual (mirip Google Forms namun dikustomisasi penuh untuk persuratan resmi & *mail merge*) yang terdiri dari **4 Tab Konfigurasi per Jenis Surat**:

##### Tab A: Pengaturan Umum, Validasi, Routing & Penyimpanan Folder
1. **Identitas Jenis Surat:**
   - Nama Surat (mis. `Surat Keterangan Aktif Kuliah`)
   - Kode Surat (mis. `SKAK`, unik, dipakai pada prefix `Nomor Ajuan`)
   - Kategori & Deskripsi Persyaratan (ditampilkan di katalog pemohon)
   - Status: `Aktif` / `Draft` / `Arsip`
   - Pola Nomor Ajuan: contoh `{{KODE}}-{{NIM}}-{{URUT_3DIGIT}}`
   - Pola Nomor Surat Resmi: contoh `B-{{NOMOR_INDUK}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}` (mendukung opsi `{{BULAN_ROMAWI}}` atau `{{BULAN_2DIGIT}}`, serta reset counter tahunan atau lanjut).
2. **Pengaturan Validasi & Pemetaan Verifikator (Wajib sesuai spesifikasi user):**
   - **Ceklis `Membutuhkan Validasi`:**
     - **Tidak Dicentang (`OFF`):** Setelah user menekan *Submit*, sistem langsung menganggap pengajuan disetujui otomatis (*auto-approve*), mengambil nomor surat induk, men-generate PDF, menyusun subfolder Drive, dan mengirim email surat terbit ke user.
     - **Dicentang (`ON`):** Pengajuan tertahan di status menunggu verifikasi. Muncul pengaturan lanjutan:
   - **Pemetaan Pihak Verifikator (jika `Membutuhkan Validasi = ON`):**
     - Opsi 1: **`Oleh Verifikator (Tim Akademik / TU FITK)`** — Antrean langsung masuk ke dashboard Verifikator Akademik & Admin. (Dapat dipilih role spesifik / semua Verifikator Akademik).
     - Opsi 2: **`Oleh Prodi (Kaprodi / Admin Prodi)`** — Antrean dirutekan secara otomatis berdasarkan field `Program Studi` yang dipilih user pada form, lalu dicocokkan dengan verifikator yang terdaftar di **`Master Prodi` / `Master Kaprodi`**. (Wajib memastikan form memiliki field yang terhubung ke Master Prodi; sistem memberi peringatan jika belum ada).
     - Opsi 3: **`Berjenjang (Prodi → Verifikator Akademik)`** — Diverifikasi Prodi terlebih dahulu, baru diteruskan ke Verifikator Akademik/TU untuk penerbitan akhir.
3. **Pengaturan Folder Besar & Auto-Subfolder:**
   - Pilihan **Folder Besar Tujuan** (tempel Link/ID Google Drive Folder atau pilih folder bawaan sistem, mis. `Root Folder Besar FITK`).
   - Toggle **Buat Subfolder Otomatis per Surat** (`Aktif` default) + pola penamaan subfolder (mis. `{{Nomor Ajuan}} - {{Nama Lengkap}}` atau `{{Jenis Surat}}/{{Tahun}}-{{Bulan}}/{{Nomor Ajuan}} - {{Nama Lengkap}}`).
   - Kebijakan Isi Subfolder: Otomatis menyimpan **seluruh berkas upload user** + **file PDF hasil generate surat** ke dalam subfolder tersebut.
4. **Pengaturan Template Surat, Penandatangan & Penentuan Warna Surat:**
   - **Sumber Template Surat:** Pilih dari Gudang Template, **Upload `.docx` baru** langsung dari builder, atau **Tempel Link Google Docs / Google Drive**.
   - **Penentuan Warna pada Surat (Letter Theme & Accent Color):**
     - Pemilih warna utama surat (*Color Picker* HEX + preset warna institusi: Biru UIN `#0055A5`, Hijau Kemenag `#006B3C`, Biru Muda FITK `#1E88E5`, Ungu, Abu-abu Netral, dll.).
     - Penerapan warna dapat mencakup: warna garis pemisah Kop Surat, warna blok pita/corner ribbon kanan bawah (`FAKULTAS ILMU TARBIYAH DAN KEGURUAN...` seperti pada PDF `SKAK` & `SKL`), warna header tabel lampiran (seperti tabel `{{Tabel Anggota}}`), warna badge/aksen pada halaman View Surat HTML, serta opsi mode stempel/TTD (`QR Only` vs `TTD + Stempel Pejabat` dari Master Pejabat).
   - **Pemetaan Variabel Sistem (`AUTO`):** Menampilkan variabel otomatis yang tersedia untuk di-paste ke Google Docs template (`{{Nomor Surat}}`, `{{Nomor Ajuan}}`, `{{Tanggal Surat}}`, `{{Bulan}}`, `{{Tahun}}`, `{{QR Code}}`, `{{Nama Kaprodi}}`, `{{NIP Kaprodi}}`, `{{Nama Pejabat}}`, `{{NIP Pejabat}}`, `{{Pangkat Pejabat}}`, `{{Jabatan Pejabat}}`, `{{TTD Pejabat}}`, `{{Stempel}}`, `{{Masa Berlaku}}`).

##### Tab B: Form Builder (Desain Pertanyaan Form)
Merancang elemen input yang tampil kepada user (mengadopsi kekuatan Google Form + `Pengaturan` & `Tipe Rule` di Excel lama, disederhanakan menjadi **2 Kategori Input Utama** plus **Grup Kolom/Tabel**):

Setiap komponen form memiliki pengaturan dasar:
- `Label Pertanyaan`
- `Nama Placeholder Template` (otomatis disarankan `{{Label}}`, bisa di-map ke tag pada template `.docx`/Docs)
- `Status` (`Aktif` / `Nonaktif`)
- `Wajib Diisi` (`REQUIRED` ceklis + pesan error kustom)
- `Teks Bantuan / Placeholder Input`
- `Auto-Prefill dari Profil Akun` (opsional: Nama, NIM, Email, Prodi)

Berikut detail **2 Kategori Input** sesuai spesifikasi user:

1. **Tipe Input 1: `TEKS` (Isian Teks & Pilihan)**
   Ketika admin memilih kategori `TEKS`, admin menentukan sub-jenisnya:
   - **1A. `Teks Biasa` (Single-Line Input):**
     - **Ketentuan Huruf (Text Formatting Rule):**
       - `Bebas / Apa Adanya`
       - `UPPERCASE` (HURUF KAPITAL SEMUA — contoh: `AHMAD NUSRON`, `PENDIDIKAN AGAMA ISLAM`)
       - `lowercase` (huruf kecil semua — contoh: `email@uinjkt.ac.id`)
       - `Besar Depan / Capitalize Each Word (Title Case)` (Huruf Pertama Tiap Kata Kapital — contoh: `Kota Bekasi`, `Limus Pratama Regency`)
     - **Ketentuan Tipe & Angka:**
       - `Format Umum / Teks`
       - `Hanya Angka` (`NUMBER_ONLY` — ceklis khusus angka, menolak huruf/simbol)
         - `Minimal Digit` (`MIN_DIGIT`, mis. 7 atau 10 digit untuk NIM; 5 digit untuk Kode Pos; 3 digit untuk RT/RW)
         - `Maksimal Digit` (`MAX_DIGIT`, mis. 14 digit untuk NIM, 5 digit untuk Kode Pos)
         - Opsional `Desimal` (untuk `IPK`, mis. rentang `0.00` – `4.00`)
       - `Format Email` (validasi sintaks email)
       - `Format Nomor Telepon / WhatsApp`
       - `Format Tanggal` (`DATE` — output di surat otomatis diformat ke Bahasa Indonesia, mis. `16 Maret 2000` atau `23 September 2026`, memperbaiki inkonsistensi serial angka tanggal Excel).
   - **1B. `Teks Panjang` (Paragraph / Textarea):**
     - Untuk isian multi-baris seperti Alamat Jalan Lengkap, Judul Skripsi/Tesis/Disertasi/Penelitian, atau Uraian Keperluan Surat.
     - Mendukung **Ketentuan Huruf** (`Bebas`, `UPPERCASE`, `lowercase`, `Besar Depan`), batas minimal/maksimal karakter, dan wajib isi.
   - **1C. `Pilihan` (Dropdown, Single Choice, atau Multiple Choice):**
     - **Mode Tampilan UI:**
       - `Dropdown` (Select box tunggal, mendukung pencarian untuk daftar panjang)
       - `Single Choice` (Radio button — memilih 1 opsi)
       - `Multiple Choice` (Checkbox — memilih lebih dari 1 opsi, output di surat digabung dengan koma atau daftar berpoin)
     - **Sumber Opsi Data:**
       - **Dari Master Data (Custom Database):** Pilih salah satu Master yang tersedia (mis. `Master Prodi`, `Master Dosen`, `Master Semester`, `Master Wilayah`, `Master Bimbingan dan Lampiran`, atau Custom Master baru).
         - Mendukung **Dropdown Bertingkat (*Cascade*)**, contoh: memilih `Jenjang` akan memfilter `Program Studi`; memilih `Program Studi` otomatis mengisi `Nama Kaprodi`, `NIP Kaprodi`, dan routing Verifikator Prodi; memilih `Provinsi → Kabupaten/Kota → Kecamatan → Kelurahan` dari `Master Wilayah`.
         - Mendukung **Auto-Lookup Kolom Master Lainnya**: misal memilih `Jenis Bimbingan = Skripsi` otomatis mengisi field `Lampiran = 1 Lembar`.
       - **Buat Sendiri (Manual Options):** Admin mengetik daftar pilihan secara manual baris per baris.
     - **Ceklis `Munculkan Opsi "Lainnya"` (`Allow Other`):**
       - Dapat dicentang baik pada pilihan **dari Master Data** maupun **Buat Sendiri**.
       - Jika dicentang, di akhir daftar opsi pada form user otomatis muncul pilihan `"Lainnya..."`. Jika user memilih `"Lainnya..."`, muncul input teks untuk mengetik jawaban custom yang kemudian masuk ke database dan template surat (mengantisipasi jika ada Prodi baru, Organisasi belum terdaftar, atau nama Instansi/Kelurahan belum ada di master).
   - **1D. `Form dengan Kolom` (Tabel Dinamis / Repeatable Group):**
     - Dirancang khusus untuk mengorganisir data kelompok/banyak baris dalam 1 surat agar tercetak menjadi **1 Tabel Terstruktur** di dokumen surat (seperti daftar anggota pada `Surat Izin Penelitian (Kelompok)`).
     - Pengaturan di Builder:
       - Nama Grup/Tabel (mis. `Daftar Anggota Kelompok`) & Placeholder Target di Template (mis. `{{Tabel Anggota}}`).
       - Batas Minimal & Maksimal Baris (mis. min 1 baris, maks 20 baris).
       - **Definisi Kolom-Kolom di dalam Tabel:** Admin menambah kolom satu per satu (mis. Kolom 1: `Nama Mahasiswa` [Teks Biasa, UPPERCASE]; Kolom 2: `NIM` [Teks Biasa, Hanya Angka]; Kolom 3: `Jenjang` [Dropdown Master Prodi]; Kolom 4: `Program Studi` [Cascade Master Prodi]; Kolom 5: `Semester` [Dropdown Master Semester]; Kolom 6: `Jabatan` [Dropdown Buat Sendiri: Ketua Kelompok / Anggota Kelompok]).
       - Opsi nomor urut otomatis (`No` 1, 2, 3...) dan pengaturan gaya tabel PDF (mengikuti warna surat yang dipilih admin!).

2. **Tipe Input 2: `UPLOAD` (Unggah Berkas ke Google Drive)**
   Ketika admin memilih tipe `UPLOAD`, admin mengatur:
   - **Ketentuan Ekstensi File yang Diizinkan:** Ceklis multi-pilihan ekstensi: `PDF (.pdf)`, `PNG (.png)`, `JPG/JPEG (.jpg, .jpeg)`, `Word (.doc/.docx)`, `Excel (.xls/.xlsx)`, atau kustom. Validasi dilakukan baik di browser (atribut `accept` & cek MIME/ekstensi sebelum upload) maupun di backend GAS.
   - **Ketentuan Ukuran Maksimal File (`Max File Size`):** Input batas ukuran dalam KB atau MB (misal `500 KB`, `2 MB`, `5 MB`, maksimal `10 MB`).
   - **Jumlah File:** Single file atau Multi-file upload.
   - **Prefix Penamaan File Otomatis:** contoh `BuktiUKT_{{NIM}}_{{YYYYMMDD}}_{{HHMMSS}}` agar seragam dengan konvensi file di folder workspace (`UKT_1606822015_20260927_052314.png`, `BeritaAcara_1606822015_20260910_224648.pdf`).
   - **Penyimpanan:** Semua file upload pengajuan otomatis masuk ke dalam **subfolder surat** tersebut di Google Drive.

##### Tab C: Mapping Template & Live Preview Form + Dokumen
- Menampilkan daftar seluruh `{{Placeholder}}` yang terdeteksi dari Template Surat, status apakah sudah terhubung ke field Form/Variabel Sistem (hijau = terhubung, merah = belum ter-mapping) untuk mencegah typo/placeholder gagal terganti saat surat dicetak.
- Mode **Preview Form Interaktif** untuk menguji tampilan di layar User (termasuk menguji rule UPPERCASE, Hanya Angka, Cascade Wilayah/Prodi, dan Tambah Baris Tabel Kelompok) sebelum dipublikasikan (`Aktif`).

##### Tab D: Pengaturan Template Email per Surat
- Mengedit Redaksi Subjek & Isi Email khusus surat tersebut untuk status `Diterima`, `Revisi`, dan `Ditolak` (dengan fallback ke template email default sistem jika tidak dikustomisasi).

---

## 7. Pemetaan Katalog 9 Surat Eksisting & Ekspansi 30 Surat

### 7.1. Konfigurasi Target 9 Jenis Surat Eksisting di Platform Baru
| Kode | Nama Surat | Validasi? | Routing Verifikator | Penandatangan Template | Input Khas Form Builder | Upload & Ekstensi |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| `SKAK` | Surat Keterangan Aktif Kuliah | Ya | Verifikator Akademik | Kabag TU FITK (TTD+Stempel Biru) | Identitas, Jenjang-Prodi (Cascade), Semester, Tahun Akademik, Keperluan Surat | Bukti Bayar UKT (`PDF, PNG, JPG`, maks 2 MB) |
| `SKL` | Surat Keterangan Lulus | Ya | Verifikator Akademik | WD Bidang Akademik (TTD+Stempel Ungu) | Identitas, Alamat + RT/RW + **Cascade Master Wilayah** + Kode Pos (5 digit angka), Jenjang-Prodi, Tgl Lulus, IPK, Predikat | 1) Berita Acara Ujian (`PDF`, 5 MB)<br>2) Lembar Pengesahan (`PDF`, 5 MB)<br>3) Bukti UKT (`PDF, PNG, JPG`, 2 MB) |
| `SKAO` | Surat Keterangan Aktif Organisasi | Ya | Verifikator Akademik | WD Bidang Kemahasiswaan, Alumni & Kerjasama | Identitas, Jenjang-Prodi, Semester, Tahun Akademik, **Organisasi** (Dropdown Master Organisasi + *Lainnya*), Keperluan Surat | 1) Bukti Bayar UKT (`PDF, PNG, JPG`, 2 MB)<br>2) Bukti Keikutsertaan Organisasi (`PDF, PNG, JPG`, 5 MB) |
| `SKB` | Surat Kelakuan Baik | Ya | Verifikator Akademik | WD Bidang Kemahasiswaan, Alumni & Kerjasama (TTD+Stempel Ungu) | Identitas, Jenjang-Prodi, Semester, Tahun Akademik, Keperluan Surat | Bukti Bayar UKT (`PDF, PNG, JPG`, 2 MB) |
| `SR` | Surat Rekomendasi | Ya | Verifikator Akademik | WD Bidang Kemahasiswaan (di kop dalam & TTD+Stempel Ungu) | Identitas, Jenjang-Prodi, Semester, Tahun Akademik, Keperluan Surat | Bukti Bayar UKT (`PDF, PNG, JPG`, 2 MB) |
| `SKT` | Surat Keterangan | Ya | Verifikator Akademik | Kabag TU FITK (TTD+Stempel Biru) | Identitas, Jenjang-Prodi, Semester, Tahun Akademik, Keperluan Surat | Bukti Bayar UKT (`PDF, PNG, JPG`, 2 MB) |
| `SB` | Surat Bimbingan | Opsional (`Tidak` atau `Ya` oleh Prodi) | **Auto-Approve** atau **Verifikator Prodi** (diambil dari Master Prodi/Kaprodi) | Ketua Program Studi (Dinamis per Prodi) | Identitas, Jenjang-Prodi (Auto-lookup Kaprodi+NIP), Semester, Tahun Akademik, Jenis Bimbingan (Auto-lookup Lampiran), Judul Penelitian (Teks Panjang), **Dosen Pembimbing 1 & 2** (`Master Dosen` + ceklis *Lainnya*), Tgl Persetujuan Prodi | Opsional: Outline/Abstrak (`PDF`, 5 MB) jika diaktifkan |
| `SIP-Individu` | Surat Izin Penelitian (Individu) | Opsional (`Tidak` atau `Ya` oleh Prodi) | **Auto-Approve** atau **Verifikator Prodi** | Ketua Program Studi (Dinamis per Prodi) | Identitas, Jenjang-Prodi (Auto-lookup Kaprodi+NIP), Semester, Tahun Akademik, Pimpinan Instansi, Jenis Penelitian, Judul Penelitian, Lampiran | Opsional (`PDF`, 5 MB) |
| `SIP-Kelompok` | Surat Izin Penelitian (Kelompok) | Opsional (`Tidak` atau `Ya` oleh Prodi) | **Auto-Approve** atau **Verifikator Prodi** | Ketua Program Studi (Dinamis per Prodi) | Sama seperti `SIP-Individu` + **Form Kolom `Daftar Anggota`** (`Nama`, `NIM` [Angka], `Jenjang`, `Program Studi`, `Semester`, `Jabatan`) → render ke `{{Tabel Anggota}}` | Opsional (`PDF`, 5 MB) |

### 7.2. Kesiapan Ekspansi Menuju 30 Jenis Persuratan FITK
Dengan *Custom Form & Custom Database*, penambahan 21+ jenis surat lainnya di FITK (misalnya: *Surat Pengantar PPL/PKL/KKN*, *Surat Keterangan Cuti Kuliah*, *Surat Pengajuan Pindah Prodi/Kampus*, *Surat Keterangan Pernah Kuliah*, *Surat Pengantar Observasi Mata Kuliah (Individu/Kelompok)*, *Surat Pengantar Magang*, *Surat Permohonan Penguji/Validator Instrumen*, *Surat Pengantar Ujian Munaqasyah/Komprehensif*, *Surat Tugas Dosen/Mahasiswa*, *Surat Keterangan Bebas Pustaka/Lab*, *Surat Pengantar Legalisir*, *Surat Rekomendasi Beasiswa/Pertukaran Pelajar*, dll.) dapat dibuat murni lewat UI Superadmin tanpa menyentuh kode program.

---

## 8. Desain Skema Database (Google Sheets)

Berikut struktur tabel (sheet) inti yang direkomendasikan di Google Sheets:

### 8.1. `DB_01_Core_System`
1. **Sheet `Users`:**
   `user_id` | `nim_nip` | `nama_lengkap` | `email` | `password_hash` | `password_salt` | `no_hp` | `prodi_id` | `role_id` | `status` (`ACTIVE`/`UNVERIFIED`/`SUSPENDED`) | `email_verified_at` | `created_at` | `updated_at`
2. **Sheet `Roles`:**
   `role_id` | `role_code` | `role_name` | `permissions_json` | `allowed_letter_ids_json` | `is_system_role`
3. **Sheet `Password_Reset_Tokens`:**
   `token_id` | `user_id` | `token_hash` | `expires_at` | `used_at` | `created_at`
4. **Sheet `Letter_Types`:**
   `letter_id` | `kode` | `nama_surat` | `kategori` | `deskripsi` | `status` (`Aktif`/`Draft`/`Arsip`) | `requires_validation` (`TRUE`/`FALSE`) | `verifier_type` (`NONE`/`AKADEMIK`/`PRODI`/`PRODI_THEN_AKADEMIK`) | `allowed_role_ids_json` | `nomor_ajuan_pattern` | `nomor_surat_pattern` | `theme_color_hex` | `accent_style` | `signature_mode` (`QR_ONLY`/`TTD_STEMPEL`) | `pejabat_id` (jika statis/non-kaprodi) | `template_source_type` (`UPLOAD`/`LINK`) | `template_doc_id` | `template_doc_url` | `parent_folder_id` | `subfolder_pattern` | `validity_days` (mis. `30` untuk SKL, `0` jika permanen) | `created_at` | `updated_at`
5. **Sheet `Form_Fields`:**
   `field_id` | `letter_id` | `order_no` | `label` | `placeholder_key` | `category` (`TEXT`/`UPLOAD`/`COLUMN_GROUP`) | `sub_type` (`SHORT_TEXT`/`LONG_TEXT`/`DROPDOWN`/`RADIO`/`CHECKBOX`/`CASCADE`) | `text_case` (`NONE`/`UPPER`/`LOWER`/`TITLE`) | `is_number_only` (`TRUE`/`FALSE`) | `min_digit` | `max_digit` | `input_format` (`PLAIN`/`EMAIL`/`PHONE`/`DATE`/`DECIMAL`) | `is_required` (`TRUE`/`FALSE`) | `error_message` | `input_placeholder` | `options_source` (`MASTER`/`CUSTOM`) | `master_id` | `master_display_col` | `cascade_parent_field_id` | `allow_other` (`TRUE`/`FALSE`) | `custom_options_json` | `allowed_extensions` (mis. `pdf,png,jpg`) | `max_file_size_mb` | `file_prefix` | `prefill_profile_key` | `status` (`Aktif`/`Nonaktif`)
6. **Sheet `Form_Column_Schemas`:**
   `col_id` | `parent_field_id` | `letter_id` | `order_no` | `col_header` | `sub_type` | `text_case` | `is_number_only` | `min_digit` | `max_digit` | `options_source` | `master_id` | `cascade_parent_col_id` | `allow_other` | `custom_options_json` | `is_required`
7. **Sheet `Email_Templates`:**
   `template_id` | `letter_id` (`GLOBAL` atau ID surat) | `trigger_status` (`Diterima`/`Revisi`/`Ditolak`/`Verifikasi_Masuk`/`Reset_Password`) | `subject_template` | `body_template_html` | `updated_at`

### 8.2. `DB_02_Master_Data` & `DB_03_Master_Wilayah`
- **`Master_Prodi`:** `prodi_id` | `jenjang` | `nama_prodi` | `singkatan` | `nama_lengkap_upper` | `kaprodi_id` | `verifier_user_ids_json` | `status`
- **`Master_Kaprodi`:** `kaprodi_id` | `nama_kaprodi` | `nip_nrp` | `tugas_tambahan` | `prodi_id` | `email` | `user_id` | `ttd_drive_id` | `status`
- **`Master_Dosen`:** `dosen_id` | `nama_pegawai` | `status_pegawai` | `kategori` | `jenis_kepegawaian`
- **`Master_Pejabat`:** `pejabat_id` | `jabatan` | `nama_pejabat` | `nip` | `pangkat_gol` | `ttd_drive_id` | `stempel_drive_id`
- **`Custom_Master_Registry`:** `master_id` | `master_code` | `master_name` | `sheet_name` | `columns_schema_json` | `is_system` | `updated_at`
- **`DB_03_Master_Wilayah` (`Master_Wilayah`):** `id_provinsi` | `nama_provinsi` | `id_kabkot` | `nama_kabkot` | `id_kecamatan` | `nama_kecamatan` | `id_kelurahan` | `nama_kelurahan`

### 8.3. `DB_04_Transactions`
1. **Sheet `Nomor_Induk_Surat`:**
   `seq_id` | `nomor_urut` (melanjutkan dari `227` → `228`, dst.) | `nomor_surat_resmi` | `nomor_ajuan` | `letter_id` | `jenis_surat` | `nama_pemohon` | `judul_surat` | `issued_at` | `status` | `view_surat_url` | `pdf_url` | `subfolder_url`
2. **Sheet `Submissions`:**
   `submission_id` | `nomor_ajuan` | `letter_id` | `user_id` | `email_pemohon` | `nama_pemohon` | `nim_pemohon` | `prodi_id` | `jenjang` | `verifier_type` | `assigned_prodi_id` | `status_verifikasi` | `status_surat` | `catatan_verifikator` | `verified_by_user_id` | `verified_at` | `nomor_induk` | `nomor_surat_resmi` | `tanggal_surat` | `bulan` | `tahun` | `subfolder_drive_id` | `subfolder_drive_url` | `pdf_file_id` | `pdf_url` | `qr_verification_url` | `qr_signature_hash` | `payload_json` | `revision_count` | `created_at` | `updated_at`
3. **Sheet `Submission_Table_Rows`:**
   `row_id` | `submission_id` | `field_id` | `row_order` | `row_data_json`
4. **Sheet `Submission_Files`:**
   `file_record_id` | `submission_id` | `field_id` | `original_filename` | `saved_filename` | `mime_type` | `size_bytes` | `drive_file_id` | `drive_url` | `uploaded_at`

---

## 9. Spesifikasi Mesin Dokumen, Warna Surat, QR & Penyimpanan

### 9.1. Mesin Generate Dokumen (`DocumentGeneratorService`)
1. **Penyalinan Template & Subtitusi Placeholder:**
   - Menduplikasi Google Docs template ke file kerja sementara di Drive, mengganti seluruh `{{Placeholder}}` dengan hasil transformasi data (termasuk format tanggal Bahasa Indonesia seperti `16 Maret 2000` dan konversi bulan Romawi `I–XII` atau 2-digit `01–12`).
   - Memastikan placeholder yang tidak memiliki nilai (opsional kosong) dibersihkan agar tidak tersisa string `{{...}}` di PDF.
2. **Render `Form Kolom` menjadi Tabel Dokumen (`{{Tabel Anggota}}`):**
   - Menemukan paragraf yang berisi tag `{{Tabel Anggota}}` (atau tag tabel kustom lain), menyisipkan Google Docs Table tepat di posisi tersebut dengan header kolom sesuai definisi `Form_Column_Schemas`, mengisi baris secara dinamis dari `Submission_Table_Rows`, memberi *border*, perataan teks, dan warna header tabel mengikuti `theme_color_hex` surat.
3. **Penerapan Warna Surat (`theme_color_hex`):**
   - **Pada Template Google Docs:** Warna garis kop surat/aksen tabel/warna blok ribbon (atau elemen vektor/tabel berkode warna penanda) dapat diwarnai secara programatik melalui `DocumentApp` (`setForegroundColor`, `setBackgroundColor`, `setBorderColor`) atau jika surat memakai mode **HTML-to-PDF Engine** (alternatif berkecepatan tinggi untuk template HTML), CSS variable `--letter-accent: <theme_color_hex>` langsung mewarnai kop garis, corner ribbon kanan bawah, judul/tabel lampiran, dan badge.
   - *Rekomendasi PRD:* Mendukung **Google Docs Template** sebagai metode utama (sesuai kebiasaan admin memakai `.docx` / Google Docs), ditambah **CSS/Theme Styling** pada halaman View Surat HTML Online serta penerapan warna tabel/garis/aksen di Docs.
4. **Penyematan QR Code & Stempel/TTD:**
   - Menghasilkan gambar QR Code beresolusi tajam (mis. ukuran 150×150 px hingga 200×200 px) berisi URL `View Surat Online` (`?page=surat&no={{Nomor Ajuan}}&sig={{qr_signature_hash}}`), lalu menyisipkannya ke dalam sel placeholder `{{QR Code}}`.
   - Jika `signature_mode == TTD_STEMPEL`, menyisipkan gambar tanda tangan + stempel pejabat dari `Master_Pejabat` atau `Master_Kaprodi` (jika tersedia).
5. **Pencegahan Halaman Kosong (Fix Bug Eksisting):**
   - Sebelum mengekspor ke PDF, skrip membersihkan paragraf kosong berlebih di akhir dokumen agar tidak terjadi halaman ke-2 kosong seperti pada template `Surat Kelakuan Baik` lama.
6. **Ekspor PDF & Pembersihan File Sementara:**
   - Mengonversi dokumen kerja menjadi blob PDF (`getAs('application/pdf')`), menyimpannya ke dalam **Subfolder Pengajuan** dengan nama standar `{{Jenis Surat}} - {{Nama Pemohon}} - {{Nomor Ajuan}}.pdf`, lalu menghapus file Google Docs sementara (`setTrashed(true)`) agar kuota Google Drive tetap bersih.

---

## 10. Kebutuhan Non-Fungsional (Non-Functional Requirements)

1. **Keamanan & Privasi Data:**
   - Semua endpoint GAS Web App (`doPost`/`doGet`) memvalidasi token sesi dan role pengguna sebelum mengeksekusi aksi sensitif (tidak ada pengecekan hak akses hanya di sisi browser).
   - File upload di Google Drive diberi izin akses terkontrol (hanya dapat diakses oleh pemilik akun/service account aplikasi, verifikator terkait, dan admin — tidak dibagikan *Public Anyone with Link* kecuali PDF surat final jika diizinkan pada View Surat).
   - Proteksi terhadap XSS (sanitasi input HTML sebelum dirender di View Surat & Panel Verifikator) dan proteksi brute-force login/reset password (rate limiting berbasis `CacheService`).
2. **Performa & Ketersediaan:**
   - Pemuatan daftar surat & dropdown Master Wilayah (83.762 baris) harus selesai dalam **< 1 detik** dengan memanfaatkan JSON caching di Drive/CacheService dan lazy-loading bertingkat (Provinsi → Kab/Kota → Kecamatan → Kelurahan).
   - Proses *Submit* hingga terbit (atau masuk antrean) stabil di bawah batas timeout 30 detik GAS per panggilan UX.
3. **Usabilitas & Responsivitas (UI/UX):**
   - Antarmuka *mobile-first* yang nyaman digunakan mahasiswa dari ponsel (terutama halaman Pengajuan Surat, Tracking, dan View Surat Online hasil scan QR), serta *desktop-optimized* untuk panel Verifikator dan Superadmin (Form Builder & Custom Database).
   - Tersedia indikator validasi *real-time* (mis. penghitung digit NIM, konversi huruf otomatis saat mengetik, batas ukuran file sebelum upload dimulai).
4. **Keterpeliharaan & Migrasi Data:**
   - Mendukung script/fitur impor data historis dari workbook lama (`0 - Nomor Induk Surat & Validator Surat.xlsx`, `Master Program Studi.xlsx`, `Master Wilayah.xlsx`, `Master Dosen`, `Master Kaprodi`, serta nomor urut induk terakhir `227`) sehingga aplikasi baru dapat langsung melanjutkan penomoran tanpa memulai dari nol.

---

## 11. Rencana Implementasi Bertahap & Kriteria Penerimaan

### 11.1. Roadmap Pengembangan (5 Fase)
| Fase | Lingkup Pekerjaan | Output Utama |
| :--- | :--- | :--- |
| **Fase 1: Fondasi Database, Auth & RBAC** | Setup 5 Spreadsheet terstruktur, migrasi data awal Master (Prodi, Kaprodi, Dosen, Wilayah JSON Cache, Nomor Induk dari `227`), modul Login, Registrasi, Role, Reset Password via Email. | Sistem Auth aktif + Master Data terpusat |
| **Fase 2: Superadmin Custom Database & Custom Form Builder** | Pembuatan UI Manajemen Master Data (+ Custom Master Builder), Template Surat & Email Manager, Form Builder (Teks Biasa/Panjang/Pilihan+Lainnya/Form Kolom/Upload+Ext+Size), Warna Surat, Setting Validasi & Routing (Akademik vs Prodi), dan Setting Folder Besar/Subfolder. | Superadmin dapat membuat & mempublish konfigurasi 9 surat awal + surat baru |
| **Fase 3: Portal User, Document Engine & Auto-Subfolder Drive** | Portal pengajuan dinamis user, mode revisi, engine mail merge Google Docs + tabel kelompok + QR + warna + PDF, pembuatan subfolder otomatis per surat di Drive, dan integrasi `LockService` Nomor Induk Surat. | Alur end-to-end pengajuan non-validasi (`SB`/`SIP`) berjalan penuh |
| **Fase 4: Panel Verifikator (Akademik & Prodi), Mirror Admin & Email Trigger** | Dashboard Verifikator Akademik & Verifikator Prodi (otomatis terfilter Prodi), Panel Verifikator di Admin, aksi Terima/Revisi/Tolak + Catatan wajib, dan pengiriman email HTML otomatis beserta log. | Seluruh 9 surat tervalidasi & non-validasi berjalan penuh |
| **Fase 5: View Surat Online (QR), Tracking Publik, UAT & Ekspansi 30 Surat** | Halaman View Surat HTML responsif via QR scan, Halaman Tracking publik, migrasi/input sisa 21 jenis persuratan FITK menuju 30 surat, serta pengujian beban & keamanan. | Sistem Go-Live FITK UIN Jakarta (30+ jenis surat) |

### 11.2. Kriteria Penerimaan Utama (Acceptance Criteria)
1. **Konfigurasi Tanpa Coding:** Superadmin berhasil membuat 1 jenis surat baru lengkap dengan field Teks (UPPERCASE & Angka min/max digit), Dropdown dari Custom Master + opsi "Lainnya", Form Kolom (tabel berulang), Upload (`PDF` maks 2 MB), warna surat, template, dan folder besar — dan form tersebut langsung muncul dan berfungsi di halaman User.
2. **Routing Validasi Akurat:**
   - Surat **tanpa ceklis** *Membutuhkan Validasi* langsung menerbitkan nomor induk surat, PDF, subfolder Drive, dan mengirim email setelah User klik Submit.
   - Surat **dengan ceklis** *Membutuhkan Validasi* bertipe *Verifikator Akademik* hanya muncul di Verifikator Akademik & Admin; yang bertipe *Verifikator Prodi* otomatis hanya muncul di Kaprodi/Verifikator Prodi sesuai Prodi yang dipilih User (dari Master Prodi/Kaprodi) & Admin.
3. **Keterkaitan Subfolder Google Drive:** Setiap surat yang selesai dibuat membentuk 1 subfolder baru di dalam Folder Besar yang berisi seluruh berkas upload pemohon dan file PDF hasil generate.
4. **QR Code → HTML Online:** Memindai QR Code pada PDF hasil generate langsung membuka halaman HTML View Surat Online yang menampilkan keabsahan, nomor surat, isi surat, penandatangan, dan status masa berlaku secara akurat.
5. **Reset Password & Email:** Pengguna umum dapat mendaftar, login, melakukan reset password via tautan email berbatas waktu, dan menerima email notifikasi saat pengajuannya `Diterima`, `Revisi`, maupun `Ditolak`.
