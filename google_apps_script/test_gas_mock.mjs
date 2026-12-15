import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GAS_DIR = path.join(__dirname, "gas_backend");
const SEED_DIR = path.join(__dirname, "seed_exports");

// --- Mock Google Workspace Runtime ---
const scriptProps = new Map();
const sentEmails = [];
const mockSheetsStore = new Map(); // ssId -> { sheets: Map(name -> rows[][]) }
const mockDriveFiles = new Map(); // fileId -> { id, name, bytes, mimeType, folderId, url }
const mockDriveFolders = new Map(); // folderId -> { id, name, parentId }
let idSeq = 100;
const nextUid = (p) => `${p}_${++idSeq}`;

function makeFolderWrapper(fid) {
  return {
    getId: () => fid,
    getName: () => mockDriveFolders.get(fid).name,
    getUrl: () => `https://drive.google.com/drive/folders/${fid}`,
    getFoldersByName: (name) => {
      const list = [...mockDriveFolders.values()].filter((f) => f.parentId === fid && f.name === name);
      let i = 0;
      return { hasNext: () => i < list.length, next: () => makeFolderWrapper(list[i++].id) };
    },
    getFolders: () => {
      const list = [...mockDriveFolders.values()].filter((f) => f.parentId === fid);
      let i = 0;
      return { hasNext: () => i < list.length, next: () => makeFolderWrapper(list[i++].id) };
    },
    createFolder: (name) => {
      const nf = nextUid("fld");
      mockDriveFolders.set(nf, { id: nf, name, parentId: fid });
      return makeFolderWrapper(nf);
    },
    setTrashed: () => {
      mockDriveFolders.delete(fid);
    },
    getFilesByName: (name) => {
      const list = [...mockDriveFiles.values()].filter((f) => f.folderId === fid && f.name === name);
      let i = 0;
      return { hasNext: () => i < list.length, next: () => makeFileWrapper(list[i++].id) };
    },
    getFiles: () => {
      const list = [...mockDriveFiles.values()].filter((f) => f.folderId === fid);
      let i = 0;
      return { hasNext: () => i < list.length, next: () => makeFileWrapper(list[i++].id) };
    },
    createFile: (blob) => {
      const nfid = nextUid("fil");
      mockDriveFiles.set(nfid, {
        id: nfid,
        name: blob.getName(),
        bytes: blob.getBytes(),
        mimeType: blob.getContentType(),
        folderId: fid,
        url: `https://drive.google.com/file/d/${nfid}/view`,
      });
      return makeFileWrapper(nfid);
    },
  };
}

function makeFileWrapper(fileId) {
  return {
    getId: () => fileId,
    getName: () => mockDriveFiles.get(fileId).name,
    getUrl: () => mockDriveFiles.get(fileId).url,
    getSize: () => mockDriveFiles.get(fileId).bytes.length,
    getBlob: () => makeBlob(mockDriveFiles.get(fileId).bytes, mockDriveFiles.get(fileId).mimeType, mockDriveFiles.get(fileId).name),
    moveTo: (folderWrap) => {
      mockDriveFiles.get(fileId).folderId = folderWrap.getId();
    },
    setSharing: () => {},
    setTrashed: () => {
      mockDriveFiles.delete(fileId);
    },
  };
}

function makeBlob(data, mimeType = "application/octet-stream", name = "blob") {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ""), "utf8");
  return {
    getBytes: () => buf,
    getDataAsString: (enc = "utf8") => buf.toString(enc.toLowerCase() === "utf-8" ? "utf8" : enc),
    getName: () => name,
    setName: (n) => makeBlob(buf, mimeType, n),
    getContentType: () => mimeType,
    getAs: (targetMime) => {
      if (targetMime === "application/pdf") {
        return makeBlob(Buffer.from(`%PDF-1.4\n%Mock GAS PDF from ${name}\n%%EOF\n`), "application/pdf", `${name}.pdf`);
      }
      return makeBlob(buf, targetMime, name);
    },
  };
}

function makeSheetWrapper(ssObj, shName) {
  const rows = ssObj.sheets.get(shName);
  return {
    getLastRow: () => rows.length,
    setFrozenRows: () => {},
    appendRow: (arr) => rows.push([...arr]),
    deleteRow: (rowIdx1) => rows.splice(rowIdx1 - 1, 1),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => rows.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
      setValues: (mat) => {
        for (let i = 0; i < mat.length; i++) {
          while (rows.length < r - 1 + i + 1) rows.push([]);
          for (let j = 0; j < mat[i].length; j++) {
            rows[r - 1 + i][c - 1 + j] = mat[i][j];
          }
        }
      },
      clearContent: () => rows.splice(r - 1, nr),
      setBackground: function () { return this; },
      setFontColor: function () { return this; },
      setFontWeight: function () { return this; },
    }),
  };
}

function makeSsWrapper(ssId) {
  const ssObj = mockSheetsStore.get(ssId);
  ssObj.tz = ssObj.tz || "Asia/Jakarta";
  return {
    getId: () => ssId,
    getUrl: () => `https://docs.google.com/spreadsheets/d/${ssId}/edit`,
    getSpreadsheetTimeZone: () => ssObj.tz,
    setSpreadsheetTimeZone: (tz) => {
      ssObj.tz = tz;
    },
    getSheets: () => [...ssObj.sheets.keys()].map((n) => makeSheetWrapper(ssObj, n)),
    getSheetByName: (n) => (ssObj.sheets.has(n) ? makeSheetWrapper(ssObj, n) : null),
    insertSheet: (n) => {
      if (!ssObj.sheets.has(n)) ssObj.sheets.set(n, []);
      return makeSheetWrapper(ssObj, n);
    },
    deleteSheet: () => {},
  };
}

const sandbox = {
  console,
  URLSearchParams,
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => scriptProps.get(k) || null,
      setProperty: (k, v) => scriptProps.set(k, String(v)),
    }),
  },
  SpreadsheetApp: {
    getActiveSpreadsheet: () => null,
    create: (name) => {
      const id = nextUid("ss");
      mockSheetsStore.set(id, { name, sheets: new Map([["Sheet1", []]]) });
      return makeSsWrapper(id);
    },
    openById: (id) => makeSsWrapper(id),
  },
  DriveApp: {
    Access: { ANYONE_WITH_LINK: "ANYONE_WITH_LINK" },
    Permission: { VIEW: "VIEW" },
    getFoldersByName: (name) => {
      const list = [...mockDriveFolders.values()].filter((f) => !f.parentId && f.name === name);
      let i = 0;
      return { hasNext: () => i < list.length, next: () => makeFolderWrapper(list[i++].id) };
    },
    createFolder: (name) => {
      const id = nextUid("fld");
      mockDriveFolders.set(id, { id, name, parentId: null });
      return makeFolderWrapper(id);
    },
    getFolderById: (id) => makeFolderWrapper(id),
    getFileById: (id) => makeFileWrapper(id),
  },
  DocumentApp: {
    ParagraphHeading: { HEADING3: "H3" },
    ElementType: { BODY_SECTION: "BODY_SECTION", TABLE_CELL: "TABLE_CELL", PARAGRAPH: "PARAGRAPH", LIST_ITEM: "LIST_ITEM", TABLE: "TABLE" },
    HorizontalAlignment: { CENTER: "CENTER", LEFT: "LEFT" },
    VerticalAlignment: { CENTER: "CENTER" },
  },
  MailApp: { sendEmail: (msg) => sentEmails.push(msg) },
  LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  ContentService: {
    MimeType: { JSON: "JSON" },
    createTextOutput: (txt) => ({ setMimeType: () => txt }),
  },
  ScriptApp: { getService: () => ({ getUrl: () => "https://script.google.com/macros/s/MOCK/exec" }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: "sha256" },
    Charset: { UTF_8: "utf8" },
    getUuid: () => crypto.randomUUID(),
    formatDate: (dt, tz, fmt) => {
      const baseMs = new Date(dt).getTime();
      const offsetMs = tz === "Asia/Jakarta" ? 7 * 3600 * 1000 : 0;
      const d = new Date(baseMs + offsetMs);
      const pad = (n) => String(n).padStart(2, "0");
      if (fmt === "d") return String(d.getUTCDate());
      if (fmt === "M") return String(d.getUTCMonth() + 1);
      if (fmt === "yyyy") return String(d.getUTCFullYear());
      if (fmt === "yyyyMMdd_HHmmss") return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
    },
    computeDigest: (_alg, str) => Array.from(crypto.createHash("sha256").update(str, "utf8").digest()),
    base64Decode: (b64) => Buffer.from(b64, "base64"),
    base64Encode: (bytes) => (Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || "")).toString("base64"),
    newBlob: (data, mime, name) => makeBlob(data, mime, name),
    unzip: () => [],
  },
};

const ctx = vm.createContext(sandbox);
for (const file of ["Config.gs", "SheetsDb.gs", "DriveMailer.gs", "Auth.gs", "Code.gs"]) {
  vm.runInContext(fs.readFileSync(path.join(GAS_DIR, file), "utf8"), ctx, { filename: file });
}

// 1. Run setupDatabaseAndDrive()
const setupRes = ctx.setupDatabaseAndDrive();
assert.ok(setupRes.spreadsheetId && setupRes.driveRootId && setupRes.systemFolderId);

// 2. Upload real exported JSON files to _SYSTEM_TEMPLATES mock Drive folder & run importCustomDatabaseFromDrive()
const sysFolder = sandbox.DriveApp.getFolderById(setupRes.systemFolderId);
sysFolder.createFile(makeBlob(fs.readFileSync(path.join(SEED_DIR, "custom_database_seed.json")), "application/json", "custom_database_seed.json"));
sysFolder.createFile(makeBlob(fs.readFileSync(path.join(SEED_DIR, "wilayah_tree_seed.json")), "application/json", "wilayah_tree_seed.json"));

const impRes = ctx.importCustomDatabaseFromDrive();
assert.equal(impRes.prodi, 18);
assert.equal(impRes.kaprodi, 18);
assert.equal(impRes.dosen, 225);
assert.equal(impRes.nomor_induk, 25);

const callApi = (method, apiPath, body = {}, token = "", query = "") =>
  JSON.parse(ctx.apiProxy(JSON.stringify({ method, path: apiPath, query, body, token })));

// 3. Verify 0 letters & Custom DB ready
assert.equal(callApi("GET", "/api/letters").letters.length, 0);
assert.equal(callApi("GET", "/api/masters/public").prodi.length, 18);
assert.ok(callApi("GET", "/api/masters/wilayah", {}, "", "level=kel&prov=Jawa%20Barat&kab=Bogor&kec=Cileungsi").items.length >= 10);

// 4. Login Superadmin & Create Custom Letter with Form Kolom
const loginRes = callApi("POST", "/api/auth/login", { email: "admin@fitk.uinjkt.ac.id", password: "admin123" });
assert.ok(loginRes.token);
const admTok = loginRes.token;

const ltRes = callApi("POST", "/api/admin/letters", {
  kode: "SK-GAS",
  nama_surat: "Surat Pengujian GAS",
  requires_validation: false,
  fields: [
    { label: "Email Aktif", placeholder_key: "Email Aktif", category: "TEXT", sub_type: "SHORT_TEXT", text_case: "LOWER", input_format: "EMAIL", is_required: 1 },
    { label: "Nama Lengkap", placeholder_key: "Nama Lengkap", category: "TEXT", sub_type: "SHORT_TEXT", text_case: "UPPER", is_required: 1 },
    { label: "NIM Mahasiswa", placeholder_key: "NIM Mahasiswa", category: "TEXT", sub_type: "SHORT_TEXT", is_number_only: 1, is_required: 1 },
    { label: "IPK", placeholder_key: "IPK", category: "TEXT", sub_type: "SHORT_TEXT", is_number_only: 1, min_digit: 2, max_digit: 4, input_format: "DECIMAL", is_required: 1 },
    { label: "Tanggal Mulai", placeholder_key: "Tanggal Mulai", category: "TEXT", sub_type: "SHORT_TEXT", input_format: "DATE", is_required: 1 },
    { label: "Waktu", placeholder_key: "Waktu", category: "TEXT", sub_type: "SHORT_TEXT", input_format: "TIME", is_required: 1 },
    { label: "Program Studi", placeholder_key: "Program Studi", category: "TEXT", sub_type: "DROPDOWN", text_case: "TITLE", options_source: "MASTER", master_code: "MASTER_PRODI", is_required: 1 },
    {
      label: "Daftar Anggota",
      placeholder_key: "Daftar Anggota",
      category: "COLUMN_GROUP",
      columns: [
        { col_header: "Nama", sub_type: "SHORT_TEXT", text_case: "TITLE", is_required: 1 },
        { col_header: "Email", sub_type: "SHORT_TEXT", text_case: "LOWER", input_format: "EMAIL", is_required: 1 },
      ],
    },
  ],
}, admTok);
assert.ok(ltRes.id);

// 5. Register Student (PENDING -> Reject Dup NIM -> Verify -> Forgot/Reset Link -> Submit Letter)
const regRes = callApi("POST", "/api/auth/register", {
  nama_lengkap: "mahasiswa uji",
  nim_nip: "11220183000011",
  email: "mhs.gas@uinjkt.ac.id",
  password: "password123",
  prodi_id: 11,
});
assert.equal(regRes.status, "PENDING");

// Duplicate NIM must fail
const dupReg = callApi("POST", "/api/auth/register", {
  nama_lengkap: "duplikat nim",
  nim_nip: "11220183000011",
  email: "dup@uinjkt.ac.id",
  password: "password123",
  prodi_id: 11,
});
assert.ok(dupReg.error);

// Pending user cannot login
const preLogin = callApi("POST", "/api/auth/login", { email: "mhs.gas@uinjkt.ac.id", password: "password123" });
assert.ok(preLogin.error);

// Admin lists users (ensure jenjang present & never undefined) and verifies student
const admUsers = callApi("GET", "/api/admin/users", {}, admTok, "page=1&page_size=50");
const mhsRow = admUsers.users.find((x) => x.email === "mhs.gas@uinjkt.ac.id");
assert.equal(mhsRow.nama_lengkap, "MAHASISWA UJI");
assert.equal(mhsRow.jenjang, "S1");
callApi("POST", "/api/verifier/users/decide", { user_id: mhsRow.id, decision: "APPROVE" }, admTok);

// Check Forgot Password email contains default https://surat-mahasiswa-fitk.pages.dev/?page=login
callApi("POST", "/api/auth/forgot-password", { email: "mhs.gas@uinjkt.ac.id" });
assert.ok(sentEmails.some((m) => String(m.body).includes("https://surat-mahasiswa-fitk.pages.dev/?page=login")));

const mhsLogin = callApi("POST", "/api/auth/login", { email: "mhs.gas@uinjkt.ac.id", password: "password123" });
const mhsTok = mhsLogin.token;
assert.ok(mhsTok);

const subRes = callApi("POST", "/api/submissions", {
  letter_id: ltRes.id,
  payload: {
    "Email Aktif": "MHS.GAS@UINJKT.AC.ID",
    "Nama Lengkap": "mahasiswa uji",
    "NIM Mahasiswa": "11220183000011",
    IPK: "3,89",
    "Tanggal Mulai": "2026-08-31",
    Waktu: "09:30",
    "Program Studi": "PENDIDIKAN GURU MADRASAH IBTIDAIYAH (PGMI)",
  },
  table_rows: {
    "Daftar Anggota": [{ Nama: "budi santoso", Email: "Budi@Test.ID" }],
  },
  files: {},
}, mhsTok);

assert.equal(subRes.status_surat, "Surat Terbit");
assert.equal(subRes.nomor_induk, 228);
assert.ok(subRes.pdf_url.includes("drive.google.com"));

const suratView = callApi("GET", "/api/public/surat", {}, "", `no=${encodeURIComponent(subRes.nomor_ajuan)}`);
assert.equal(suratView.surat.validity_status, "VALID");
assert.equal(suratView.surat.payload["Nama Lengkap"], "MAHASISWA UJI");
assert.equal(suratView.surat.payload.IPK, "3,89");
assert.equal(suratView.surat.payload["Tanggal Mulai"], "31 Agustus 2026");
assert.equal(suratView.surat.payload.Waktu, "09:30");
assert.equal(suratView.surat.payload["Program Studi"], "Pendidikan Guru Madrasah Ibtidaiyah (PGMI)");
assert.ok(suratView.surat.qr_url.startsWith("https://surat-mahasiswa-fitk.pages.dev/?page=surat"));
assert.equal(suratView.surat.tables["Daftar Anggota"][0].Nama, "Budi Santoso");
assert.equal(suratView.surat.tables["Daftar Anggota"][0].Email, "budi@test.id");

// Verify MailApp sent HTML email containing View Surat & Drive PDF
const issuedMail = sentEmails.find((m) => m.subject.includes("Surat Pengujian GAS"));
assert.ok(issuedMail && issuedMail.htmlBody && issuedMail.htmlBody.includes("Buka View Surat"));
assert.ok(issuedMail.htmlBody.includes("drive.google.com"));

// Admin stats should return direct Drive pdf_url on nomor_induk_list + last_nomor_surat_resmi
const admStats = callApi("GET", "/api/admin/stats", {}, admTok);
assert.ok(admStats.nomor_induk_list[0].pdf_url.includes("drive.google.com"));
assert.ok(admStats.last_nomor_surat_resmi);

// Superadmin & DOSEN blocked from submitting letters (403)
assert.ok(callApi("POST", "/api/submissions", { letter_id: ltRes.id, payload: {} }, admTok).error);

// Master Pejabat CRUD check
callApi("POST", "/api/admin/master/pejabat", { kode: "DEKAN_GAS", jabatan: "Dekan", nama_pejabat: "Prof. Dekan", nip: "1970" }, admTok);
const pejList = callApi("GET", "/api/masters/public").pejabat;
const pjGas = pejList.find((p) => p.kode === "DEKAN_GAS");
assert.ok(pjGas);
callApi("DELETE", `/api/admin/master/pejabat/${pjGas.id}`, {}, admTok);

// 6. Test Bulk Import + Excel Sheet Trigger + DOSEN role + Settings Yearly Reset
const bulkRes = callApi("POST", "/api/admin/users/bulk-import", {
  rows: [
    { nama_lengkap: "mahasiswa batch 1", nim_nip: "1125001", email: "b1@mhs.uinjkt.ac.id", role_code: "USER", prodi_kode: "PGMI", password: "pw1" },
    { nama_lengkap: "dosen verif gas", nim_nip: "1980002", email: "dosen@uinjkt.ac.id", role_code: "DOSEN", prodi_kode: "PGMI", password: "pw2" },
  ],
}, admTok);
assert.equal(bulkRes.inserted, 2);

const dosLogin = callApi("POST", "/api/auth/login", { email: "dosen@uinjkt.ac.id", password: "pw2" });
assert.ok(Array.isArray(callApi("GET", "/api/verifier/queue", {}, dosLogin.token).queue));
assert.ok(callApi("GET", "/api/admin/users", {}, dosLogin.token).error);

callApi("PUT", "/api/admin/settings", { nomor_induk_last: 0, nomor_surat_digits: 3, portal_base_url: "https://surat-mahasiswa-fitk.pages.dev" }, admTok);
const subResetRes = callApi("POST", "/api/submissions", {
  letter_id: ltRes.id,
  payload: {
    "Email Aktif": "MHS.GAS@UINJKT.AC.ID",
    "Nama Lengkap": "mahasiswa uji",
    "NIM Mahasiswa": "11220183000011",
    IPK: "3.92",
    "Tanggal Mulai": "2027-01-15",
    Waktu: "10:15",
    "Program Studi": "PENDIDIKAN GURU MADRASAH IBTIDAIYAH (PGMI)",
  },
  table_rows: {
    "Daftar Anggota": [{ Nama: "ani lestari", Email: "Ani@Test.ID" }],
  },
  files: {},
}, mhsTok);
assert.equal(subResetRes.nomor_induk, 1);
assert.ok(subResetRes.nomor_surat_resmi.startsWith("B-001/"));

assert.ok(callApi("GET", "/api/bootstrap").letters.length === 1);
assert.ok(sentEmails.length >= 4);

// 7. Backup, Reset to Default (wipe Drive files & transactions while preserving Masters & Custom DB), & Restore
const bkpRes = callApi("GET", "/api/admin/backup", {}, admTok);
assert.ok(bkpRes.backup_meta && bkpRes.data.submissions.length >= 2);

assert.ok(callApi("POST", "/api/admin/reset-default", { confirm_text: "NO" }, admTok).error);
const rstRes = callApi("POST", "/api/admin/reset-default", { confirm_text: "RESET", delete_letters: true }, admTok);
assert.ok(rstRes.deleted_files_count >= 1);
assert.equal(rstRes.preserved.master_prodi, 18);
assert.ok(rstRes.preserved.custom_masters >= 10);

const afterResetStats = callApi("GET", "/api/admin/stats", {}, admTok);
assert.equal(afterResetStats.total_submissions, 0);
assert.equal(afterResetStats.total_letters, 0);
assert.equal(afterResetStats.total_users, 1);

const restoreRes = callApi("POST", "/api/admin/restore", { backup: bkpRes }, admTok);
assert.ok(restoreRes.restored.submissions >= 2);
assert.equal(callApi("GET", "/api/admin/stats", {}, admTok).total_letters, 1);

// 8. Verify WIB timestamp consistency (plain text ' prefix stripped on read & raw Date object formatted cleanly without UTC 'Z' shift)
const emailRowsSh = mockSheetsStore.get(scriptProps.get("FITK_SPREADSHEET_ID")).sheets.get("EMAIL_OUTBOX");
assert.ok(emailRowsSh.length >= 2);
const sentAtWritten = emailRowsSh[1][7];
assert.ok(String(sentAtWritten).startsWith("'20"), "Timestamp must be written with leading apostrophe so Google Sheets preserves exact WIB string!");
emailRowsSh[1][7] = new Date("2026-12-14T08:41:11.000Z"); // simulates raw Date in Sheets
ctx.invalidateSheetCache_("EMAIL_OUTBOX");
const outboxAfterDate = callApi("GET", "/api/email-outbox");
const oldestMail = outboxAfterDate.emails[outboxAfterDate.emails.length - 1];
assert.equal(oldestMail.sent_at, "2026-12-14 15:41:11");

// 9. Verify Custom Database per-row Edit/Delete + Hard Refresh Auto-ID Assignment for direct Google Sheet manual rows
const ssObj = mockSheetsStore.get(scriptProps.get("FITK_SPREADSHEET_ID"));
// Simulate admin manually typing a new Dosen row and a new Prodi row directly in Google Sheet WITHOUT id/status
ssObj.sheets.get("MASTER_DOSEN").push(["", "Dr. Manual Sheet Dosen", "", "Dosen", "Dosen FITK"]);
ssObj.sheets.get("MASTER_PRODI").push(["", "S1", "Prodi Manual Sheet", "PMS", "", "", "", ""]);

const syncRes = callApi("POST", "/api/admin/sync-sheets", {}, admTok);
assert.ok(syncRes.ok !== false && syncRes.bootstrap);
assert.ok(syncRes.auto_assigned >= 2, "Manual sheet rows without ID must receive auto-assigned IDs!");
const manualDosen = syncRes.bootstrap.dosen.find((d) => d.nama_pegawai === "Dr. Manual Sheet Dosen");
const manualProdi = syncRes.bootstrap.prodi.find((p) => p.singkatan === "PMS");
assert.ok(manualDosen && Number(manualDosen.id) > 0 && manualDosen.status === "Aktif");
assert.ok(manualProdi && Number(manualProdi.id) > 0 && manualProdi.nama_lengkap_upper === "PRODI MANUAL SHEET (PMS)");

// Per-row Edit & Delete on Dosen, Prodi, Kaprodi, & Custom Master Item + Delete Custom Master
const editDos = callApi("PUT", `/api/admin/master/dosen/${manualDosen.id}`, {
  nama_pegawai: "Dr. Manual Edited", status: "Aktif", kategori: "Dosen", jenis_kepegawaian: "Dosen Tetap"
}, admTok);
assert.equal(editDos.ok, true);
assert.equal(callApi("GET", "/api/masters/public").dosen.find((d) => d.id === manualDosen.id).nama_pegawai, "Dr. Manual Edited");
assert.equal(callApi("DELETE", `/api/admin/master/dosen/${manualDosen.id}`, {}, admTok).ok, true);
assert.equal(callApi("DELETE", `/api/admin/master/prodi/${manualProdi.id}`, {}, admTok).ok, true);

const kapAdd = callApi("POST", "/api/admin/master/kaprodi", { nama_kaprodi: "Kaprodi Temp GAS", nip_nrp: "111", tugas_tambahan: "Kaprodi Uji", email: "kt@uin.ac.id" }, admTok);
assert.equal(callApi("PUT", `/api/admin/master/kaprodi/${kapAdd.id}`, { nama_kaprodi: "Kaprodi Edited GAS", nip_nrp: "222", tugas_tambahan: "Kaprodi Uji 2", email: "kt2@uin.ac.id" }, admTok).ok, true);
assert.equal(callApi("DELETE", `/api/admin/master/kaprodi/${kapAdd.id}`, {}, admTok).ok, true);

const cmAdd = callApi("POST", "/api/admin/custom-masters", { master_code: "GAS_CM", master_name: "Custom Temp", columns: ["Judul"] }, admTok);
const cmItem = callApi("POST", `/api/admin/custom-masters/${cmAdd.id}/items`, { data: { Judul: "Awal" } }, admTok);
assert.equal(callApi("PUT", `/api/admin/custom-masters/items/${cmItem.id}`, { data: { Judul: "Diubah" } }, admTok).ok, true);
assert.equal(callApi("GET", "/api/masters/public").custom_masters.MASTER_GAS_CM.items[0].Judul, "Diubah");
assert.equal(callApi("DELETE", `/api/admin/custom-masters/items/${cmItem.id}`, {}, admTok).ok, true);
assert.equal(callApi("DELETE", `/api/admin/custom-masters/${cmAdd.id}`, {}, admTok).ok, true);

// 10. Auto-approve letter draft preview + Google Docs inline {{Tabel}} placement & proportional column widths check
const mhsTok2 = callApi("POST", "/api/auth/login", { email: "mhs.gas@uinjkt.ac.id", password: "password123" }).token;
const prevApiRes = callApi("POST", "/api/submissions/preview", {
  letter_id: ltRes.id,
  payload: {
    "Email Aktif": "MHS.GAS@UINJKT.AC.ID",
    "Nama Lengkap": "mahasiswa uji",
    "NIM Mahasiswa": "11220183000011",
    IPK: "3,89",
    "Tanggal Mulai": "2026-08-31",
    Waktu: "09:30",
    "Program Studi": "PENDIDIKAN GURU MADRASAH IBTIDAIYAH (PGMI)",
  },
  table_rows: {
    "Daftar Anggota": [{ Nama: "siti aminah", Email: "Siti@UIN.ac.id" }],
  },
  files: {},
}, mhsTok2);
assert.equal(prevApiRes.ok, true);
assert.equal(prevApiRes.preview.clean_payload["Nama Lengkap"], "MAHASISWA UJI");
assert.equal(prevApiRes.preview.clean_payload["Tanggal Mulai"], "31 Agustus 2026");
assert.ok(prevApiRes.preview.pdf_base64 && Buffer.from(prevApiRes.preview.pdf_base64, "base64").toString("utf8").startsWith("%PDF-1.4"));
assert.ok(prevApiRes.preview.html_preview && prevApiRes.preview.html_preview.includes("MAHASISWA UJI"));
assert.ok(prevApiRes.preview.blocks.some((b) => b.type === "table" && b.name === "Daftar Anggota"));

// Verify insertTablesIntoDocBody_ replaces {{Tabel Anggota}} inline with NO page break and proportional column widths
const docColWidths = [];
const docCellStyles = [];
let pageBreakCount = 0;
let insertedAtIdx = -1;
const bodyChildren = [];
const makeMockPara = (text, metaRef) => {
  const p = {
    _text: text,
    getType: () => "PARAGRAPH",
    getParent: () => mockDocBody,
    asText: () => ({
      getText: () => p._text,
      setFontSize: () => {},
      setBold: () => {},
      setForegroundColor: (col) => { if (metaRef) metaRef.fg = col; },
    }),
    replaceText: (pat, rep) => { p._text = p._text.replace(new RegExp(pat, "g"), rep); },
    setSpacingBefore: () => p,
    setSpacingAfter: () => p,
    setLineSpacing: () => p,
    setAlignment: () => p,
    editAsText: () => p.asText(),
  };
  return p;
};
const mockDocBody = {
  getType: () => "BODY_SECTION",
  getPageWidth: () => 595.28,
  getMarginLeft: () => 56.7,
  getMarginRight: () => 56.7,
  appendPageBreak: () => { pageBreakCount += 1; },
  appendParagraph: (t) => { const p = makeMockPara(t); bodyChildren.push(p); return p; },
  getChildIndex: (el) => bodyChildren.indexOf(el),
  removeChild: (el) => { const i = bodyChildren.indexOf(el); if (i >= 0) bodyChildren.splice(i, 1); },
  findText: (pat) => {
    const cleanPat = pat.replace(/^\(\?i\)/, "");
    const re = new RegExp(cleanPat, pat.startsWith("(?i)") ? "i" : "");
    const found = bodyChildren.find((ch) => re.test(ch.asText().getText()));
    return found ? { getElement: () => found.asText() && Object.assign(found.asText(), { getParent: () => found }) } : null;
  },
  insertTable: (idx, matrix) => {
    insertedAtIdx = idx;
    const tblObj = {
      _matrix: matrix,
      getType: () => "TABLE",
      setColumnWidth: (ci, w) => { docColWidths[ci] = w; },
      setBorderWidth: () => {},
      setBorderColor: () => {},
      getNumRows: () => matrix.length,
      getRow: (r) => ({
        getCell: (c) => {
          const st = { r, c, bg: "", fg: "" };
          docCellStyles.push(st);
          const cp = makeMockPara(matrix[r][c], st);
          return {
            setBackgroundColor: (bg) => { st.bg = bg; },
            setPaddingTop: () => {},
            setPaddingBottom: () => {},
            setPaddingLeft: () => {},
            setPaddingRight: () => {},
            setVerticalAlignment: () => {},
            getNumChildren: () => 1,
            getChild: () => ({ getType: () => "PARAGRAPH", asParagraph: () => cp }),
          };
        },
      }),
    };
    bodyChildren.splice(idx, 0, tblObj);
    return tblObj;
  },
  appendTable: (matrix) => mockDocBody.insertTable(bodyChildren.length, matrix),
};
bodyChildren.push(makeMockPara("Adapun nama mahasiswa berikut:"));
bodyChildren.push(makeMockPara("{{Tabel Anggota}}"));
bodyChildren.push(makeMockPara("Demikian surat ini dibuat."));

ctx.insertTablesIntoDocBody_(mockDocBody, {
  "Tabel Anggota": [{
    "Nama Mahasiswa": "SULTHAN HADIST",
    NIM: "1234567",
    Jenjang: "S1",
    "Program Studi": "Pendidikan Guru Madrasah Ibtidaiyah (PGMI)",
    Semester: "4 (Empat)",
    Jabatan: "Ketua Kelompok",
  }],
}, "#0D949E");

assert.equal(pageBreakCount, 0, "Must NEVER append a forced page break when {{Tabel Anggota}} is in the template!");
assert.equal(insertedAtIdx, 1, "Table must be inserted directly below the prepared text (index 1)!");
assert.equal(bodyChildren.length, 3);
assert.equal(bodyChildren[1].getType(), "TABLE");
assert.ok(docColWidths[0] <= 30, `No column should be compact (~24-28pt), got ${docColWidths[0]}`);
assert.ok(docColWidths[4] > docColWidths[0] * 3, `Program Studi column must be much wider than No column (${docColWidths[4]} vs ${docColWidths[0]})`);
assert.ok(docColWidths[5] >= 48, `Semester column must stay wide enough not to wrap mid-word (${docColWidths[5]})`);
const sumTblW = docColWidths.reduce((a, b) => a + b, 0);
assert.ok(Math.abs(sumTblW - 425.2) <= 2.5, `Table total width on A4 must balance 3cm left & right (~425.2pt), got ${sumTblW}`);
const hdrStyle = docCellStyles.find((s) => s.r === 0 && s.c === 0);
assert.equal(hdrStyle.bg, "#E5E7EB");
assert.equal(hdrStyle.fg, "#000000");

// 11. Editable/Toggleable Hero Banner + Web Maintenance Mode with Dev Preview Link & Admin Access
const png1pxB64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const upBannerRes = callApi("POST", "/api/admin/upload-banner", { name: "banner_gas.png", base64: png1pxB64 }, admTok);
assert.equal(upBannerRes.ok, true);
assert.ok(upBannerRes.url.includes("lh3.googleusercontent.com/d/"));

callApi("PUT", "/api/admin/settings", {
  banner_enabled: "0",
  banner_title: "Banner GAS Custom",
  footer_copyright: "© 2026 FITK GAS Custom",
  maintenance_mode: "1",
  maintenance_message: "Sedang pemeliharaan GAS.",
  maintenance_dev_key: "gas-dev-secret",
}, admTok);

const pubMaintBoot = callApi("GET", "/api/bootstrap");
assert.equal(pubMaintBoot.settings.banner_enabled, "0");
assert.equal(pubMaintBoot.settings.banner_image_url, upBannerRes.url);
assert.equal(pubMaintBoot.settings.footer_copyright, "© 2026 FITK GAS Custom");
assert.equal(pubMaintBoot.settings.maintenance_mode, "1");
assert.equal(pubMaintBoot.settings.dev_access_valid, false);
assert.equal(pubMaintBoot.settings.maintenance_dev_key, undefined);

const devMaintBoot = callApi("GET", "/api/bootstrap", {}, "", "dev=gas-dev-secret");
assert.equal(devMaintBoot.settings.dev_access_valid, true);

// Non-admin login & registration must be blocked during maintenance without dev token; SUPERADMIN stays allowed
assert.ok(callApi("POST", "/api/auth/login", { email: "mhs.gas@uinjkt.ac.id", password: "password123" }).error);
assert.ok(callApi("POST", "/api/auth/register", { nama_lengkap: "x", nim_nip: "99", email: "x@uin.ac.id", password: "password123" }).error);
assert.ok(callApi("POST", "/api/auth/login", { email: "admin@fitk.uinjkt.ac.id", password: "admin123" }).token);
assert.ok(callApi("POST", "/api/auth/login", { email: "mhs.gas@uinjkt.ac.id", password: "password123", dev_key: "gas-dev-secret" }).token);

callApi("PUT", "/api/admin/settings", { banner_enabled: "1", maintenance_mode: "0" }, admTok);

// 12. Excel Export Data Surat endpoint with date range & letter_code filters
const expAllGas = callApi("GET", "/api/admin/export-surat", {}, admTok);
assert.ok(expAllGas.total >= 2);
const rGas0 = expAllGas.rows[0];
for (const rk of ["nomor_urut", "nomor_surat_resmi", "nomor_ajuan", "letter_code", "jenis_surat", "judul_surat", "status", "pdf_url"]) {
  assert.ok(rk in rGas0, `Missing key ${rk}`);
}
assert.ok(String(rGas0.pdf_url).includes("drive.google.com"));
const expCodeGas = callApi("GET", "/api/admin/export-surat", {}, admTok, `letter_code=${encodeURIComponent(ltRes.id ? rGas0.letter_code : "UJI")}`);
assert.ok(expCodeGas.total >= 2 && expCodeGas.rows.every((r) => r.letter_code === rGas0.letter_code));
const expEmptyDate = callApi("GET", "/api/admin/export-surat", {}, admTok, "start_date=2099-01-01&end_date=2099-12-31");
assert.equal(expEmptyDate.total, 0);

console.log(JSON.stringify({
  gas_mock_status: "ALL_PASSED",
  prodi_imported: impRes.prodi,
  dosen_imported: impRes.dosen,
  issued_nomor_induk: subRes.nomor_induk,
  drive_pdf_url: subRes.pdf_url,
  emails_sent_via_mailapp: sentEmails.length,
  auto_assigned_ids_on_sync: syncRes.auto_assigned,
  doc_table_widths: docColWidths,
}, null, 2));
