/**
 * Konfigurasi Global, Nama Sheet Database, dan Helper Utilitas
 * Backend Google Apps Script - Persuratan Digital FITK UIN Jakarta
 */

const SHEETS = {
  ROLES: "ROLES",
  USERS: "USERS",
  SESSIONS: "SESSIONS",
  RESET_TOKENS: "RESET_TOKENS",
  MASTER_PRODI: "MASTER_PRODI",
  MASTER_KAPRODI: "MASTER_KAPRODI",
  MASTER_DOSEN: "MASTER_DOSEN",
  MASTER_PEJABAT: "MASTER_PEJABAT",
  MASTER_WILAYAH: "MASTER_WILAYAH",
  CUSTOM_MASTERS: "CUSTOM_MASTERS",
  CUSTOM_MASTER_ITEMS: "CUSTOM_MASTER_ITEMS",
  LETTER_TYPES: "LETTER_TYPES",
  FORM_FIELDS: "FORM_FIELDS",
  FORM_TABLE_COLUMNS: "FORM_TABLE_COLUMNS",
  NOMOR_INDUK_SURAT: "NOMOR_INDUK_SURAT",
  SUBMISSIONS: "SUBMISSIONS",
  EMAIL_OUTBOX: "EMAIL_OUTBOX",
  AUDIT_LOGS: "AUDIT_LOGS",
  APP_SETTINGS: "APP_SETTINGS",
  IMPORT_PENGGUNA: "IMPORT_PENGGUNA",
};

const PROP_KEYS = {
  SPREADSHEET_ID: "FITK_SPREADSHEET_ID",
  DRIVE_ROOT_ID: "FITK_DRIVE_ROOT_ID",
  ARSIP_FOLDER_ID: "FITK_ARSIP_FOLDER_ID",
  STAGING_FOLDER_ID: "FITK_STAGING_FOLDER_ID",
  SYSTEM_FOLDER_ID: "FITK_SYSTEM_FOLDER_ID",
  QR_SECRET: "FITK_QR_SECRET",
  WEBAPP_URL: "FITK_WEBAPP_URL",
  PORTAL_BASE_URL: "FITK_PORTAL_BASE_URL",
  NOMOR_INDUK_LAST: "FITK_NOMOR_INDUK_LAST",
};

const FOLDER_BESAR_DEFAULT = "Arsip_Surat";
const ROMAN_MONTHS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const INDO_MONTHS = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function nowStr_() {
  return Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
}

function formatIndoDate_(dateStr) {
  let dt = new Date();
  if (dateStr) {
    const parsed = new Date(String(dateStr).slice(0, 10));
    if (!isNaN(parsed.getTime())) dt = parsed;
  }
  const day = Number(Utilities.formatDate(dt, "Asia/Jakarta", "d"));
  const month = Number(Utilities.formatDate(dt, "Asia/Jakarta", "M"));
  const year = Utilities.formatDate(dt, "Asia/Jakarta", "yyyy");
  return {
    tanggal: `${day} ${INDO_MONTHS[month]} ${year}`,
    bulanRomawi: ROMAN_MONTHS[month],
    bulan2Digit: month < 10 ? `0${month}` : String(month),
    tahun: year,
  };
}

function safeFsName_(val, maxLen) {
  const limit = maxLen || 36;
  const cleaned = String(val || "")
    .replace(/[^a-zA-Z0-9 \-_.]/g, "_")
    .replace(/^[ .]+|[ .]+$/g, "");
  return cleaned.slice(0, limit).trim() || "item";
}

function applyTextCase_(val, mode) {
  const s = String(val || "").trim();
  if (mode === "UPPER") return s.toUpperCase();
  if (mode === "LOWER") return s.toLowerCase();
  if (mode === "TITLE") {
    return s.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  }
  return s;
}

function sha256Hex_(input) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(input || ""),
    Utilities.Charset.UTF_8
  );
  return raw.map((b) => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
}

function hashPassword_(password, existingSalt) {
  const salt = existingSalt || Utilities.getUuid().replace(/-/g, "").slice(0, 32);
  let digest = sha256Hex_(`${salt}:${password}`);
  for (let i = 0; i < 8; i++) {
    digest = sha256Hex_(`${salt}:${digest}:${password}`);
  }
  return { salt, hash: digest };
}

function verifyPassword_(password, salt, storedHash) {
  const calc = hashPassword_(password, salt);
  return calc.hash === storedHash;
}

function makeQrSig_(nomorAjuan) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty(PROP_KEYS.QR_SECRET) || "FITK-UINJKT-GAS-SECRET-2026";
  return sha256Hex_(`${nomorAjuan}|${secret}`).slice(0, 12);
}

function parseJsonSafe_(str, fallback) {
  if (str === null || str === undefined || str === "") return fallback;
  if (typeof str === "object") return str;
  try {
    return JSON.parse(String(str));
  } catch (_) {
    return fallback;
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function extractDriveId_(linkOrId) {
  const s = String(linkOrId || "").trim();
  if (!s) return "";
  const m = s.match(/[-\w]{25,}/);
  return m ? m[0] : "";
}

function generateQrSvgTag_(urlText) {
  // QR rendered via external crisp API in image tag fallback inside OfficialLetterView HTML
  const encoded = encodeURIComponent(String(urlText || ""));
  return `<img src="https://quickchart.io/qr?text=${encoded}&size=150&margin=1" alt="QR Validasi Surat" width="132" height="132" style="display:block;" />`;
}
