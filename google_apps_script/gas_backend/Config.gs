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
  NOMOR_SURAT_DIGITS: "FITK_NOMOR_SURAT_DIGITS",
  NOMOR_SURAT_PATTERN_DEFAULT: "FITK_NOMOR_SURAT_PATTERN_DEFAULT",
  BANNER_ENABLED: "FITK_BANNER_ENABLED",
  BANNER_IMAGE_URL: "FITK_BANNER_IMAGE_URL",
  BANNER_TITLE: "FITK_BANNER_TITLE",
  BANNER_SUBTITLE: "FITK_BANNER_SUBTITLE",
  MAINTENANCE_MODE: "FITK_MAINTENANCE_MODE",
  MAINTENANCE_MESSAGE: "FITK_MAINTENANCE_MESSAGE",
  MAINTENANCE_DEV_KEY: "FITK_MAINTENANCE_DEV_KEY",
  FOOTER_COPYRIGHT: "FITK_FOOTER_COPYRIGHT",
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
  if (dateStr && /^\d{4}-\d{2}-\d{2}/.test(String(dateStr).trim())) {
    const parts = String(dateStr).trim().slice(0, 10).split("-");
    const year = parts[0];
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        tanggal: `${day} ${INDO_MONTHS[month]} ${year}`,
        bulanRomawi: ROMAN_MONTHS[month],
        bulan2Digit: month < 10 ? `0${month}` : String(month),
        tahun: year,
      };
    }
  }
  const dt = new Date();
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

const ACRONYM_WORDS_SET = {
  FITK: 1, UIN: 1, PGMI: 1, PIAUD: 1, PAUD: 1, PBA: 1, PBI: 1, PBSI: 1, PMTK: 1, PBIO: 1, PKIM: 1, PFIS: 1,
  MPI: 1, PAI: 1, TBIN: 1, TMTK: 1, IPS: 1, IPA: 1, PPKN: 1, BK: 1, SD: 1, SMP: 1, SMA: 1, SMK: 1, MA: 1,
  MTS: 1, MI: 1, RA: 1, TK: 1, S1: 1, S2: 1, S3: 1, D3: 1, D4: 1, SK: 1, SKL: 1, KRS: 1, KHS: 1, KTM: 1,
  KTP: 1, KK: 1, SIM: 1, STNK: 1, NIM: 1, NIP: 1, NIDN: 1, IPK: 1, TU: 1, LPDP: 1, BAZNAS: 1, BUMN: 1,
  PNS: 1, ASN: 1, PPPK: 1, BPJS: 1, NPWP: 1, RI: 1, DKI: 1, DIY: 1, NTB: 1, NTT: 1, JKT: 1, PP: 1, UU: 1,
  PT: 1, CV: 1, RS: 1, RSUD: 1, BRI: 1, BNI: 1, BSI: 1, BTN: 1, BEM: 1, DEMA: 1, SEMA: 1, HMPS: 1, UKM: 1,
  KKN: 1, PLP: 1, PPL: 1, PPG: 1, PKL: 1, TOEFL: 1, IELTS: 1, TOAFL: 1, PKH: 1, KIP: 1, RUU: 1, SOP: 1,
  SKPI: 1, LSM: 1, BKKBN: 1, PEMDA: 1, II: 1, III: 1, IV: 1, VI: 1, VII: 1, VIII: 1, IX: 1, XI: 1, XII: 1,
  XIII: 1, XIV: 1, XV: 1, XVI: 1, XVII: 1, XVIII: 1, XIX: 1, XX: 1,
};

function applyTextCase_(val, mode) {
  const s = String(val || "").trim();
  if (mode === "UPPER") return s.toUpperCase();
  if (mode === "LOWER") return s.toLowerCase();
  if (mode === "TITLE") {
    const hasLower = /[a-z]/.test(s);
    return s.replace(/\S+/g, (tok) => {
      const m = tok.match(/^([^A-Za-z0-9]*)([A-Za-z0-9]+)([^A-Za-z0-9]*)$/);
      if (!m) return tok.charAt(0).toUpperCase() + tok.slice(1).toLowerCase();
      const lead = m[1], core = m[2], trail = m[3];
      const upCore = core.toUpperCase();
      if (ACRONYM_WORDS_SET[upCore]) return `${lead}${upCore}${trail}`;
      if (hasLower && core.length >= 2 && core.length <= 6 && core === upCore) return `${lead}${upCore}${trail}`;
      if (lead === "(" && trail === ")" && core.length >= 2 && core.length <= 6 && core === upCore) return `${lead}${upCore}${trail}`;
      return `${lead}${core.charAt(0).toUpperCase()}${core.slice(1).toLowerCase()}${trail}`;
    });
  }
  return s;
}

function formatNomorUrut_(urut, digits) {
  const d = Number(digits || 0);
  const raw = String(urut);
  return d > 1 ? raw.padStart(d, "0") : raw;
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
