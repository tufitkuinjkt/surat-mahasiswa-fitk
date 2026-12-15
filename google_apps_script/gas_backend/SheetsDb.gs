/**
 * Mesin Database Google Sheets & Inisialisasi Struktur Folder Google Drive
 * Menjalankan setupDatabaseAndDrive() sekali saat deploy pertama kali.
 */

const SHEET_SCHEMAS = {
  [SHEETS.ROLES]: [
    "id", "role_code", "role_name", "description", "permissions_json", "allowed_letter_codes_json", "is_system"
  ],
  [SHEETS.USERS]: [
    "id", "nim_nip", "nama_lengkap", "email", "password_salt", "password_hash", "no_hp", "prodi_id", "role_code", "status", "created_at"
  ],
  [SHEETS.SESSIONS]: ["token", "user_id", "expires_at", "created_at"],
  [SHEETS.RESET_TOKENS]: ["id", "user_id", "token_hash", "raw_token", "expires_at", "used_at", "created_at"],
  [SHEETS.MASTER_PRODI]: [
    "id", "jenjang", "nama_prodi", "singkatan", "nama_lengkap_upper", "kaprodi_id", "verifier_user_id", "status"
  ],
  [SHEETS.MASTER_KAPRODI]: ["id", "nama_kaprodi", "nip_nrp", "tugas_tambahan", "email", "status"],
  [SHEETS.MASTER_DOSEN]: ["id", "nama_pegawai", "status", "kategori", "jenis_kepegawaian"],
  [SHEETS.MASTER_PEJABAT]: ["id", "kode", "a_n", "jabatan", "nama_pejabat", "nip", "pangkat_gol", "ttd_asset"],
  [SHEETS.MASTER_WILAYAH]: ["id", "id_prov", "nama_prov", "id_kab", "nama_kab", "id_kec", "nama_kec", "id_kel", "nama_kel"],
  [SHEETS.CUSTOM_MASTERS]: ["id", "master_code", "master_name", "description", "columns_json", "is_system", "created_at"],
  [SHEETS.CUSTOM_MASTER_ITEMS]: ["id", "master_id", "data_json", "is_active", "sort_order"],
  [SHEETS.LETTER_TYPES]: [
    "id", "kode", "nama_surat", "kategori", "deskripsi", "status", "requires_validation", "verifier_type",
    "nomor_ajuan_pattern", "nomor_surat_pattern", "theme_color_hex", "accent_style", "signature_mode",
    "pejabat_kode", "layout_type", "template_source_type", "template_link", "template_doc_name",
    "template_body_json", "folder_besar", "subfolder_pattern", "validity_days",
    "email_subject_approved", "email_body_approved", "email_subject_revision", "email_body_revision",
    "email_subject_rejected", "email_body_rejected", "created_at", "updated_at"
  ],
  [SHEETS.FORM_FIELDS]: [
    "id", "letter_id", "order_no", "label", "placeholder_key", "category", "sub_type", "text_case",
    "is_number_only", "min_digit", "max_digit", "input_format", "is_required", "error_message",
    "input_placeholder", "options_source", "master_code", "cascade_parent_key", "allow_other",
    "custom_options_json", "allowed_extensions", "max_file_size_mb", "file_prefix", "prefill_key", "status"
  ],
  [SHEETS.FORM_TABLE_COLUMNS]: [
    "id", "field_id", "letter_id", "order_no", "col_header", "sub_type", "text_case", "is_number_only",
    "min_digit", "max_digit", "options_source", "master_code", "cascade_parent_col_header",
    "allow_other", "custom_options_json", "input_format", "is_required"
  ],
  [SHEETS.NOMOR_INDUK_SURAT]: [
    "id", "nomor_urut", "nomor_surat_resmi", "nomor_ajuan", "letter_code", "jenis_surat",
    "nama_pemohon", "judul_surat", "issued_at", "status", "view_url", "pdf_rel_path", "subfolder_rel_path"
  ],
  [SHEETS.SUBMISSIONS]: [
    "id", "nomor_ajuan", "letter_id", "letter_code", "user_id", "email_pemohon", "nama_pemohon", "nim_pemohon",
    "prodi_id", "prodi_nama", "jenjang", "verifier_type", "assigned_prodi_id", "status_verifikasi",
    "status_surat", "catatan", "verified_by", "verified_at", "nomor_induk", "nomor_surat_resmi",
    "tanggal_surat", "bulan", "tahun", "subfolder_rel_path", "subfolder_drive_id", "pdf_rel_path",
    "pdf_drive_id", "pdf_drive_url", "qr_sig", "payload_json", "table_rows_json", "files_json",
    "revision_count", "created_at", "updated_at"
  ],
  [SHEETS.EMAIL_OUTBOX]: [
    "id", "recipient_email", "subject", "body_text", "trigger_type", "related_nomor_ajuan", "status", "sent_at"
  ],
  [SHEETS.AUDIT_LOGS]: [
    "id", "actor_email", "actor_role", "action", "target", "detail", "created_at"
  ],
  [SHEETS.APP_SETTINGS]: ["key", "value", "updated_at"],
  [SHEETS.IMPORT_PENGGUNA]: [
    "nama_lengkap", "nim_nip", "email", "role_code", "prodi_kode_atau_nama", "password", "status", "hasil_sync"
  ],
};

// Cache in-memory per HTTP/RPC invocation
const _SHEET_MEM_CACHE = {};

function getSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const ssId = props.getProperty(PROP_KEYS.SPREADSHEET_ID);
  if (ssId) return SpreadsheetApp.openById(ssId);
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    props.setProperty(PROP_KEYS.SPREADSHEET_ID, active.getId());
    return active;
  }
  throw new Error("Spreadsheet Database belum diinisialisasi. Jalankan setupDatabaseAndDrive() terlebih dahulu.");
}

function getOrCreateChildFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent.createFolder(name);
}

function getDriveFolders_() {
  const props = PropertiesService.getScriptProperties();
  const rootId = props.getProperty(PROP_KEYS.DRIVE_ROOT_ID);
  const arsipId = props.getProperty(PROP_KEYS.ARSIP_FOLDER_ID);
  const stagingId = props.getProperty(PROP_KEYS.STAGING_FOLDER_ID);
  const sysId = props.getProperty(PROP_KEYS.SYSTEM_FOLDER_ID);
  if (!rootId || !arsipId || !stagingId || !sysId) {
    throw new Error("Folder Google Drive belum siap. Jalankan setupDatabaseAndDrive() terlebih dahulu.");
  }
  return {
    root: DriveApp.getFolderById(rootId),
    arsip: DriveApp.getFolderById(arsipId),
    staging: DriveApp.getFolderById(stagingId),
    system: DriveApp.getFolderById(sysId),
  };
}

function getStagingFolderFast_() {
  const stagingId = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.STAGING_FOLDER_ID);
  if (!stagingId) return getDriveFolders_().staging;
  return DriveApp.getFolderById(stagingId);
}

/**
 * Jalankan fungsi ini SEKALI dari editor Google Apps Script untuk membuat
 * seluruh Spreadsheet Database + Folder Google Drive + akun Superadmin awal.
 */
function setupDatabaseAndDrive() {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const existingSsId = props.getProperty(PROP_KEYS.SPREADSHEET_ID);
  if (existingSsId) {
    ss = SpreadsheetApp.openById(existingSsId);
  } else {
    ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create("DB_Persuratan_Digital_FITK");
    props.setProperty(PROP_KEYS.SPREADSHEET_ID, ss.getId());
    try {
      if (typeof ss.setSpreadsheetTimeZone === "function" && ss.getSpreadsheetTimeZone() !== "Asia/Jakarta") {
        ss.setSpreadsheetTimeZone("Asia/Jakarta");
      }
    } catch (_) {}
  }

  // Create Folder Besar tree inside Google Drive
  let rootFolder = null;
  const existingRootId = props.getProperty(PROP_KEYS.DRIVE_ROOT_ID);
  if (existingRootId) {
    rootFolder = DriveApp.getFolderById(existingRootId);
  } else {
    const folders = DriveApp.getFoldersByName("FITK_Persuratan_Digital_Drive");
    rootFolder = folders.hasNext() ? folders.next() : DriveApp.createFolder("FITK_Persuratan_Digital_Drive");
    props.setProperty(PROP_KEYS.DRIVE_ROOT_ID, rootFolder.getId());
  }

  const arsipFolder = getOrCreateChildFolder_(rootFolder, FOLDER_BESAR_DEFAULT);
  const stagingFolder = getOrCreateChildFolder_(rootFolder, "_STAGING");
  const systemFolder = getOrCreateChildFolder_(rootFolder, "_SYSTEM_TEMPLATES");

  props.setProperty(PROP_KEYS.ARSIP_FOLDER_ID, arsipFolder.getId());
  props.setProperty(PROP_KEYS.STAGING_FOLDER_ID, stagingFolder.getId());
  props.setProperty(PROP_KEYS.SYSTEM_FOLDER_ID, systemFolder.getId());
  if (!props.getProperty(PROP_KEYS.QR_SECRET)) {
    props.setProperty(PROP_KEYS.QR_SECRET, Utilities.getUuid());
  }

  // Place Spreadsheet inside rootFolder if newly created outside it
  try {
    DriveApp.getFileById(ss.getId()).moveTo(rootFolder);
  } catch (_) {}

  // Ensure all 18 sheets and formatted headers
  Object.keys(SHEET_SCHEMAS).forEach((name) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    const cols = SHEET_SCHEMAS[name];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]);
      sh.getRange(1, 1, 1, cols.length)
        .setBackground("#0D949E")
        .setFontColor("#FFFFFF")
        .setFontWeight("bold");
      sh.setFrozenRows(1);
    }
  });

  // Remove default empty "Sheet1" if unused
  const s1 = ss.getSheetByName("Sheet1");
  if (s1 && ss.getSheets().length > 1 && s1.getLastRow() <= 1) {
    try {
      ss.deleteSheet(s1);
    } catch (_) {}
  }

  // Seed default Roles, Pejabat, & 1 Superadmin if empty (zero demo users/letters)
  if (sheetAll_(SHEETS.ROLES).length === 0) {
    [
      {
        id: 1,
        role_code: "SUPERADMIN",
        role_name: "Superadmin FITK",
        description: "Akses penuh seluruh modul admin, verifikator, database, form builder, dan user.",
        permissions_json: '["all"]',
        allowed_letter_codes_json: '["*"]',
        is_system: 1,
      },
      {
        id: 2,
        role_code: "VERIFIER_AKADEMIK",
        role_name: "Verifikator Akademik / TU",
        description: "Memverifikasi ajuan surat tingkat fakultas (Akademik & Kemahasiswaan).",
        permissions_json: '["verify_akademik","tracking","view_surat"]',
        allowed_letter_codes_json: '["*"]',
        is_system: 1,
      },
      {
        id: 3,
        role_code: "VERIFIER_PRODI",
        role_name: "Verifikator Prodi (Kaprodi/Admin Prodi)",
        description: "Memverifikasi ajuan surat tingkat Program Studi sesuai Prodi binaan.",
        permissions_json: '["verify_prodi","tracking","view_surat"]',
        allowed_letter_codes_json: '["*"]',
        is_system: 1,
      },
      {
        id: 4,
        role_code: "DOSEN",
        role_name: "Dosen / Verifikator",
        description: "Dosen FITK yang berperan sebagai Verifikator pengajuan surat sesuai Prodi binaan atau Fakultas.",
        permissions_json: '["verify_akademik","verify_prodi","tracking","view_surat"]',
        allowed_letter_codes_json: '["*"]',
        is_system: 1,
      },
      {
        id: 5,
        role_code: "USER",
        role_name: "Pengguna Umum (Mahasiswa/Civitas)",
        description: "Mengajukan surat, merevisi ajuan, melacak progres, dan mengunduh PDF.",
        permissions_json: '["submit_letter","tracking","view_surat"]',
        allowed_letter_codes_json: '["*"]',
        is_system: 1,
      },
    ].forEach((r) => sheetAppend_(SHEETS.ROLES, r));
  }

  if (sheetAll_(SHEETS.USERS).length === 0) {
    const pwd = hashPassword_("admin123");
    sheetAppend_(SHEETS.USERS, {
      id: 1,
      nim_nip: "198801012015031001",
      nama_lengkap: "Superadmin Tata Usaha FITK",
      email: "admin@fitk.uinjkt.ac.id",
      password_salt: pwd.salt,
      password_hash: pwd.hash,
      no_hp: "",
      prodi_id: "",
      role_code: "SUPERADMIN",
      status: "ACTIVE",
      created_at: nowStr_(),
    });
  }

  if (sheetAll_(SHEETS.MASTER_PEJABAT).length === 0) {
    [
      { id: 1, kode: "KABAG_TU", a_n: "a.n. Dekan", jabatan: "Kabag TU FITK", nama_pejabat: "Imam Thobroni, S.E.", nip: "19730605199803 1 001", pangkat_gol: "", ttd_asset: "ttd_kabag_tu.png" },
      { id: 2, kode: "WD1", a_n: "a.n. Dekan", jabatan: "Wakil Dekan Bidang Akademik", nama_pejabat: "Dr. Yanti Herlanti, M.Pd.", nip: "19710119 200801 2 010", pangkat_gol: "", ttd_asset: "ttd_wd1.png" },
      { id: 3, kode: "WD3", a_n: "a.n. Dekan", jabatan: "Wakil Dekan Bidang Kemahasiswaan, Alumni dan Kerjasama", nama_pejabat: "Salamah Agung, M.A., Ph.D.", nip: "19790624 200604 2 002", pangkat_gol: "Pembina TK. IV/a", ttd_asset: "ttd_wd3.png" },
    ].forEach((p) => sheetAppend_(SHEETS.MASTER_PEJABAT, p));
  }

  if (sheetAll_(SHEETS.APP_SETTINGS).length === 0) {
    setSetting_("portal_base_url", "https://surat-mahasiswa-fitk.pages.dev");
    setSetting_("nomor_induk_last", "227");
  }
  generateUserImportTemplateSheet_();

  return {
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    driveRootId: rootFolder.getId(),
    driveRootUrl: rootFolder.getUrl(),
    systemFolderId: systemFolder.getId(),
  };
}

/**
 * Mengimpor seluruh Custom Database (Prodi, Kaprodi, Dosen, Custom Masters, & Baseline Nomor Induk)
 * dari file `custom_database_seed.json` yang diunggah ke folder `_SYSTEM_TEMPLATES` Google Drive.
 */
function importCustomDatabaseFromDrive() {
  const { system } = getDriveFolders_();
  const files = system.getFilesByName("custom_database_seed.json");
  if (!files.hasNext()) {
    throw new Error("File custom_database_seed.json belum ditemukan di folder _SYSTEM_TEMPLATES Google Drive.");
  }
  const seed = JSON.parse(files.next().getBlob().getDataAsString("UTF-8"));

  if (seed.master_kaprodi) sheetReplaceAll_(SHEETS.MASTER_KAPRODI, seed.master_kaprodi);
  if (seed.master_prodi) sheetReplaceAll_(SHEETS.MASTER_PRODI, seed.master_prodi);
  if (seed.master_dosen) sheetReplaceAll_(SHEETS.MASTER_DOSEN, seed.master_dosen);
  if (seed.master_pejabat) sheetReplaceAll_(SHEETS.MASTER_PEJABAT, seed.master_pejabat);
  if (seed.custom_masters) sheetReplaceAll_(SHEETS.CUSTOM_MASTERS, seed.custom_masters);
  if (seed.custom_master_items) sheetReplaceAll_(SHEETS.CUSTOM_MASTER_ITEMS, seed.custom_master_items);
  if (seed.nomor_induk_surat) sheetReplaceAll_(SHEETS.NOMOR_INDUK_SURAT, seed.nomor_induk_surat);

  return {
    status: "imported",
    prodi: (seed.master_prodi || []).length,
    kaprodi: (seed.master_kaprodi || []).length,
    dosen: (seed.master_dosen || []).length,
    custom_masters: (seed.custom_masters || []).length,
    nomor_induk: (seed.nomor_induk_surat || []).length,
  };
}

// ---------------------------------------------------------------------------
// Generic Sheet ORM Helpers
// ---------------------------------------------------------------------------

function invalidateSheetCache_(sheetName) {
  delete _SHEET_MEM_CACHE[sheetName];
}

function clearAllSheetMemCache_() {
  Object.keys(_SHEET_MEM_CACHE).forEach((k) => delete _SHEET_MEM_CACHE[k]);
}

function syncMasterSheetsAndAutoIds_() {
  clearAllSheetMemCache_();
  invalidatePublicCaches_(false);
  const ss = getSpreadsheet_();
  const targetSheets = [
    SHEETS.MASTER_PRODI,
    SHEETS.MASTER_KAPRODI,
    SHEETS.MASTER_DOSEN,
    SHEETS.MASTER_PEJABAT,
    SHEETS.CUSTOM_MASTERS,
    SHEETS.CUSTOM_MASTER_ITEMS,
    SHEETS.LETTER_TYPES,
    SHEETS.FORM_FIELDS,
    SHEETS.FORM_TABLE_COLUMNS,
  ];
  let autoAssignedCount = 0;

  targetSheets.forEach((sheetName) => {
    const sh = ss.getSheetByName(sheetName);
    if (!sh) return;
    const lastRow = sh.getLastRow();
    const cols = SHEET_SCHEMAS[sheetName] || [];
    if (lastRow <= 1 || cols.length === 0) return;

    const idIdx = cols.indexOf("id");
    const statusIdx = cols.indexOf("status");
    const activeIdx = cols.indexOf("is_active");
    const prodiNmIdx = cols.indexOf("nama_prodi");
    const prodiSkIdx = cols.indexOf("singkatan");
    const prodiUpperIdx = cols.indexOf("nama_lengkap_upper");

    const range = sh.getRange(2, 1, lastRow - 1, cols.length);
    const matrix = range.getValues();
    let maxId = 0;
    matrix.forEach((rowArr) => {
      if (idIdx >= 0) {
        const n = Number(rowArr[idIdx] || 0);
        if (!isNaN(n) && n > maxId) maxId = n;
      }
    });

    let dirty = false;
    matrix.forEach((rowArr) => {
      const hasData = rowArr.some((v, idx) => idx !== idIdx && v !== "" && v !== null && v !== undefined);
      if (!hasData) return;

      if (idIdx >= 0 && (rowArr[idIdx] === "" || rowArr[idIdx] === null || rowArr[idIdx] === undefined || isNaN(Number(rowArr[idIdx])) || Number(rowArr[idIdx]) <= 0)) {
        maxId += 1;
        rowArr[idIdx] = maxId;
        autoAssignedCount += 1;
        dirty = true;
      }
      if (statusIdx >= 0 && (rowArr[statusIdx] === "" || rowArr[statusIdx] === null)) {
        rowArr[statusIdx] = "Aktif";
        dirty = true;
      }
      if (activeIdx >= 0 && (rowArr[activeIdx] === "" || rowArr[activeIdx] === null)) {
        rowArr[activeIdx] = 1;
        dirty = true;
      }
      if (sheetName === SHEETS.MASTER_PRODI && prodiUpperIdx >= 0 && !String(rowArr[prodiUpperIdx] || "").trim() && prodiNmIdx >= 0 && String(rowArr[prodiNmIdx] || "").trim()) {
        const nm = String(rowArr[prodiNmIdx]).trim().toUpperCase();
        const sk = prodiSkIdx >= 0 ? String(rowArr[prodiSkIdx] || "").trim().toUpperCase() : "";
        rowArr[prodiUpperIdx] = sk ? `${nm} (${sk})` : nm;
        dirty = true;
      }
    });

    if (dirty) {
      range.setValues(matrix);
    }
  });

  clearAllSheetMemCache_();
  invalidatePublicCaches_(false);
  return { autoAssignedCount };
}

function getScriptCacheSafe_() {
  try {
    return typeof CacheService !== "undefined" ? CacheService.getScriptCache() : null;
  } catch (_) {
    return null;
  }
}

function cacheGetJson_(key) {
  const c = getScriptCacheSafe_();
  if (!c) return null;
  try {
    const raw = c.get(key);
    if (!raw) return null;
    if (raw.startsWith("GZ:")) {
      const b64 = raw.slice(3);
      const gzBlob = Utilities.newBlob(Utilities.base64Decode(b64), "application/x-gzip");
      return JSON.parse(Utilities.ungzip(gzBlob).getDataAsString("UTF-8"));
    }
    if (raw.startsWith("CHK:")) {
      const n = Number(raw.slice(4));
      const chunkKeys = [];
      for (let i = 0; i < n; i++) chunkKeys.push(`${key}__c${i}`);
      const chunksMap = typeof c.getAll === "function" ? c.getAll(chunkKeys) : null;
      let joined = "";
      for (let i = 0; i < n; i++) {
        const part = chunksMap ? chunksMap[chunkKeys[i]] : c.get(chunkKeys[i]);
        if (!part) return null;
        joined += part;
      }
      if (joined.startsWith("GZ:")) {
        const gzBlob = Utilities.newBlob(Utilities.base64Decode(joined.slice(3)), "application/x-gzip");
        return JSON.parse(Utilities.ungzip(gzBlob).getDataAsString("UTF-8"));
      }
      return JSON.parse(joined);
    }
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function cachePutJson_(key, obj, ttlSec) {
  const c = getScriptCacheSafe_();
  if (!c) return;
  try {
    const jsonStr = JSON.stringify(obj);
    let payloadStr = jsonStr;
    if (jsonStr.length > 40000 && typeof Utilities !== "undefined" && typeof Utilities.gzip === "function") {
      try {
        const gz = Utilities.gzip(Utilities.newBlob(jsonStr, "application/json", "cache.json"));
        const gzStr = "GZ:" + Utilities.base64Encode(gz.getBytes());
        if (gzStr.length < jsonStr.length) payloadStr = gzStr;
      } catch (_) {}
    }
    const ttl = ttlSec || 300;
    if (payloadStr.length < 95000) {
      c.put(key, payloadStr, ttl);
      return;
    }
    // Split across chunks if compressed payload still exceeds 95KB
    const chunkSize = 85000;
    const totalChunks = Math.ceil(payloadStr.length / chunkSize);
    if (totalChunks <= 8) {
      const kv = {};
      kv[key] = `CHK:${totalChunks}`;
      for (let i = 0; i < totalChunks; i++) {
        kv[`${key}__c${i}`] = payloadStr.slice(i * chunkSize, (i + 1) * chunkSize);
      }
      if (typeof c.putAll === "function") c.putAll(kv, ttl);
      else Object.keys(kv).forEach((k) => c.put(k, kv[k], ttl));
    }
  } catch (_) {}
}

function cacheSessionUser_(token, userObj, expSec) {
  if (!token || !userObj) return;
  const skey = `sess_${sha256Hex_(token).slice(0, 24)}`;
  cachePutJson_(skey, { exp: Number(expSec || 0), user: userObj }, 600);
}

function getCachedSessionUser_(token) {
  if (!token) return null;
  const skey = `sess_${sha256Hex_(token).slice(0, 24)}`;
  const hit = cacheGetJson_(skey);
  if (!hit || !hit.user) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (hit.exp && Number(hit.exp) <= nowSec) return null;
  return hit.user;
}

function invalidateSessionCache_(token) {
  const c = getScriptCacheSafe_();
  if (!c || !token) return;
  try {
    c.remove(`sess_${sha256Hex_(token).slice(0, 24)}`);
  } catch (_) {}
}

function invalidatePublicCaches_(mastersOnly) {
  const c = getScriptCacheSafe_();
  if (!c) return;
  try {
    c.removeAll(
      mastersOnly ? ["fitk_masters_pub_v1"] : ["fitk_bootstrap_v1", "fitk_masters_pub_v1", "fitk_letters_pub_v1"]
    );
  } catch (_) {}
}

function ensureSettingSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(SHEETS.APP_SETTINGS);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.APP_SETTINGS);
    const cols = SHEET_SCHEMAS[SHEETS.APP_SETTINGS];
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    sh.setFrozenRows(1);
  }
}

const _FAST_SETTING_PROP_MAP = {
  portal_base_url: PROP_KEYS.PORTAL_BASE_URL,
  nomor_induk_last: PROP_KEYS.NOMOR_INDUK_LAST,
  nomor_surat_digits: PROP_KEYS.NOMOR_SURAT_DIGITS,
  nomor_surat_pattern_default: PROP_KEYS.NOMOR_SURAT_PATTERN_DEFAULT,
  banner_enabled: PROP_KEYS.BANNER_ENABLED,
  banner_image_url: PROP_KEYS.BANNER_IMAGE_URL,
  banner_title: PROP_KEYS.BANNER_TITLE,
  banner_subtitle: PROP_KEYS.BANNER_SUBTITLE,
  maintenance_mode: PROP_KEYS.MAINTENANCE_MODE,
  maintenance_message: PROP_KEYS.MAINTENANCE_MESSAGE,
  maintenance_dev_key: PROP_KEYS.MAINTENANCE_DEV_KEY,
  footer_copyright: PROP_KEYS.FOOTER_COPYRIGHT,
};

function getSetting_(key, defaultVal) {
  const props = PropertiesService.getScriptProperties();
  const propKey = _FAST_SETTING_PROP_MAP[key];
  if (propKey) {
    const pv = props.getProperty(propKey);
    if (pv !== null) return pv;
  }
  const cSettings = cacheGetJson_("fitk_app_settings_map_v1");
  if (cSettings && cSettings[key] !== undefined) {
    return String(cSettings[key]);
  }
  try {
    ensureSettingSheet_();
    const allRows = sheetAll_(SHEETS.APP_SETTINGS);
    const mapObj = {};
    allRows.forEach((r) => {
      if (r.key) mapObj[String(r.key)] = String(r.value !== undefined ? r.value : "");
    });
    cachePutJson_("fitk_app_settings_map_v1", mapObj, 600);
    if (mapObj[key] !== undefined && mapObj[key] !== "") return mapObj[key];
  } catch (_) {}
  return defaultVal !== undefined ? defaultVal : "";
}

function setSetting_(key, value, skipSheetOrCacheFlush) {
  const props = PropertiesService.getScriptProperties();
  const propKey = _FAST_SETTING_PROP_MAP[key];
  if (propKey) props.setProperty(propKey, String(value));
  const c = getScriptCacheSafe_();
  if (c) {
    try {
      c.remove("fitk_app_settings_map_v1");
    } catch (_) {}
  }
  ensureSettingSheet_();
  const rows = sheetAll_(SHEETS.APP_SETTINGS);
  if (rows.some((r) => String(r.key) === String(key))) {
    sheetUpdateBy_(SHEETS.APP_SETTINGS, "key", String(key), { value: String(value), updated_at: nowStr_() });
  } else {
    sheetAppend_(SHEETS.APP_SETTINGS, { key: String(key), value: String(value), updated_at: nowStr_() });
  }
  if (!skipSheetOrCacheFlush && key !== "nomor_induk_last") {
    invalidatePublicCaches_();
  }
}

function getPortalBaseUrl_() {
  const v = String(getSetting_("portal_base_url", "https://surat-mahasiswa-fitk.pages.dev") || "https://surat-mahasiswa-fitk.pages.dev")
    .trim()
    .replace(/\/$/, "");
  return v || "https://surat-mahasiswa-fitk.pages.dev";
}

function isDevKeyValidGas_(devCandidate) {
  const cand = String(devCandidate || "").trim();
  if (!cand) return false;
  const realKey = String(getSetting_("maintenance_dev_key", "fitk-dev-2026") || "fitk-dev-2026").trim();
  return Boolean(realKey && cand === realKey);
}

function getPublicSiteSettingsGas_(devCandidate) {
  const portalUrl = getPortalBaseUrl_();
  const bEnabled = String(getSetting_("banner_enabled", "1"));
  const mMode = String(getSetting_("maintenance_mode", "0"));
  return {
    portal_base_url: portalUrl,
    banner_enabled: bEnabled === "0" ? "0" : "1",
    banner_image_url: String(getSetting_("banner_image_url", "") || ""),
    banner_title: String(getSetting_("banner_title", "Layanan Surat Mahasiswa FITK") || "Layanan Surat Mahasiswa FITK"),
    banner_subtitle: String(getSetting_("banner_subtitle", "UIN Syarif Hidayatullah Jakarta") || "UIN Syarif Hidayatullah Jakarta"),
    maintenance_mode: mMode === "1" ? "1" : "0",
    maintenance_message: String(
      getSetting_(
        "maintenance_message",
        "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi."
      ) || "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi."
    ),
    footer_copyright: String(
      getSetting_("footer_copyright", "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist") ||
        "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist"
    ),
    dev_access_valid: isDevKeyValidGas_(devCandidate),
  };
}

function ensureDosenRoleExists_() {
  const roles = sheetAll_(SHEETS.ROLES);
  if (!roles.some((r) => r.role_code === "DOSEN")) {
    sheetAppend_(SHEETS.ROLES, {
      role_code: "DOSEN",
      role_name: "Dosen / Verifikator",
      description: "Dosen FITK yang berperan sebagai Verifikator pengajuan surat sesuai Prodi binaan atau Fakultas.",
      permissions_json: '["verify_akademik","verify_prodi","tracking","view_surat"]',
      allowed_letter_codes_json: '["*"]',
      is_system: 1,
    });
  }
}

const TIMESTAMP_COLS_SET = {
  created_at: 1,
  updated_at: 1,
  verified_at: 1,
  issued_at: 1,
  sent_at: 1,
  used_at: 1,
};

function formatCellWriteVal_(colName, val) {
  if (val === undefined || val === null) return "";
  if (TIMESTAMP_COLS_SET[colName] && typeof val === "string" && /^\d{4}-\d{2}-\d{2}/.test(val)) {
    // Store timestamps as plain text in Google Sheets (via leading ') so Sheets never shifts timezone into Date objects
    return val.startsWith("'") ? val : `'${val}`;
  }
  return val;
}

function sheetAll_(sheetName) {
  if (_SHEET_MEM_CACHE[sheetName]) return _SHEET_MEM_CACHE[sheetName];
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(sheetName);
  if (!sh) return [];
  const lastRow = sh.getLastRow();
  const cols = SHEET_SCHEMAS[sheetName];
  if (lastRow <= 1) {
    _SHEET_MEM_CACHE[sheetName] = [];
    return [];
  }
  let ssTz = "Asia/Jakarta";
  try {
    if (typeof ss.getSpreadsheetTimeZone === "function") {
      ssTz = ss.getSpreadsheetTimeZone() || "Asia/Jakarta";
    }
  } catch (_) {}
  const vals = sh.getRange(2, 1, lastRow - 1, cols.length).getValues();
  const rows = vals
    .map((rowArr, idx) => {
      if (!rowArr.some((v) => v !== "" && v !== null && v !== undefined)) return null;
      const obj = { _rowIndex: idx + 2 };
      cols.forEach((c, ci) => {
        let cellVal = rowArr[ci];
        if (cellVal instanceof Date || (cellVal && Object.prototype.toString.call(cellVal) === "[object Date]")) {
          cellVal = Utilities.formatDate(cellVal, ssTz, "yyyy-MM-dd HH:mm:ss");
        } else if (TIMESTAMP_COLS_SET[c] && typeof cellVal === "string" && cellVal.startsWith("'")) {
          cellVal = cellVal.slice(1);
        }
        obj[c] = cellVal;
      });
      return obj;
    })
    .filter(Boolean);
  _SHEET_MEM_CACHE[sheetName] = rows;
  return rows;
}

function nextIdFor_(sheetName) {
  const rows = sheetAll_(sheetName);
  let maxId = 0;
  rows.forEach((r) => {
    const n = Number(r.id || 0);
    if (n > maxId) maxId = n;
  });
  return maxId + 1;
}

function getOrCreateSheet_(sheetName) {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ss.insertSheet(sheetName);
    const cols = SHEET_SCHEMAS[sheetName];
    if (cols && cols.length) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]);
      sh.setFrozenRows(1);
    }
  }
  return sh;
}

function sheetAppend_(sheetName, obj) {
  const sh = getOrCreateSheet_(sheetName);
  const cols = SHEET_SCHEMAS[sheetName];
  const payload = { ...obj };
  if (cols.includes("id") && !payload.id) {
    payload.id = nextIdFor_(sheetName);
  }
  const rowVals = cols.map((c) => formatCellWriteVal_(c, payload[c]));
  sh.appendRow(rowVals);
  invalidateSheetCache_(sheetName);
  return payload;
}

function sheetReplaceAll_(sheetName, objectsList) {
  const sh = getOrCreateSheet_(sheetName);
  const cols = SHEET_SCHEMAS[sheetName];
  const lastRow = sh.getLastRow();
  if (lastRow > 1) {
    sh.getRange(2, 1, lastRow - 1, cols.length).clearContent();
  }
  if (objectsList && objectsList.length > 0) {
    const matrix = objectsList.map((o) =>
      cols.map((c) => formatCellWriteVal_(c, o[c]))
    );
    sh.getRange(2, 1, matrix.length, cols.length).setValues(matrix);
  }
  invalidateSheetCache_(sheetName);
}

function sheetUpdateBy_(sheetName, matchCol, matchVal, patchObj) {
  const sh = getOrCreateSheet_(sheetName);
  const cols = SHEET_SCHEMAS[sheetName];
  const rows = sheetAll_(sheetName);
  let updated = 0;
  rows.forEach((r) => {
    if (String(r[matchCol]) === String(matchVal)) {
      const merged = { ...r, ...patchObj };
      const rowVals = cols.map((c) => formatCellWriteVal_(c, merged[c]));
      sh.getRange(r._rowIndex, 1, 1, cols.length).setValues([rowVals]);
      updated += 1;
    }
  });
  if (updated > 0) invalidateSheetCache_(sheetName);
  return updated;
}

function sheetAppendBatch_(sheetName, objectsList) {
  if (!objectsList || objectsList.length === 0) return [];
  const sh = getOrCreateSheet_(sheetName);
  const cols = SHEET_SCHEMAS[sheetName];
  const hasId = cols.includes("id");
  let nextId = hasId ? nextIdFor_(sheetName) : 1;
  const saved = [];
  const matrix = objectsList.map((obj) => {
    const payload = { ...obj };
    if (hasId && !payload.id) {
      payload.id = nextId++;
    }
    saved.push(payload);
    return cols.map((c) => formatCellWriteVal_(c, payload[c]));
  });
  const startRow = Math.max(2, sh.getLastRow() + 1);
  sh.getRange(startRow, 1, matrix.length, cols.length).setValues(matrix);
  invalidateSheetCache_(sheetName);
  return saved;
}

function sheetDeleteBy_(sheetName, matchCol, matchVal) {
  const sh = getOrCreateSheet_(sheetName);
  const rows = sheetAll_(sheetName).filter((r) => String(r[matchCol]) === String(matchVal));
  // Delete bottom-up so row indices don't shift
  rows.sort((a, b) => b._rowIndex - a._rowIndex);
  rows.forEach((r) => sh.deleteRow(r._rowIndex));
  if (rows.length > 0) invalidateSheetCache_(sheetName);
  return rows.length;
}

/**
 * Trigger Menu & Template Excel/Spreadsheet IMPORT_PENGGUNA di Google Sheets
 */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu("FITK Persuratan")
      .addItem("1. Siapkan Sheet Template Import Pengguna", "generateUserImportTemplateSheet_")
      .addItem("2. Jalankan Import Pengguna Sekarang", "importUsersFromSheetTrigger")
      .addItem("3. Setup / Upgrade Database & Drive", "setupDatabaseAndDrive")
      .addToUi();
  } catch (_) {}
}

function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sh = e.range.getSheet();
    if (sh.getName() !== SHEETS.IMPORT_PENGGUNA) return;
    const row = e.range.getRow();
    const col = e.range.getColumn();
    if (row > 1 && col === 1) {
      const val = String(e.range.getValue() || "").trim();
      if (val && val !== val.toUpperCase()) {
        e.range.setValue(val.toUpperCase());
      }
    }
  } catch (_) {}
}

function generateUserImportTemplateSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(SHEETS.IMPORT_PENGGUNA);
  if (!sh) sh = ss.insertSheet(SHEETS.IMPORT_PENGGUNA);
  const cols = SHEET_SCHEMAS[SHEETS.IMPORT_PENGGUNA];
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    sh.getRange(1, 1, 1, cols.length).setBackground("#0D949E").setFontColor("#FFFFFF").setFontWeight("bold");
    sh.setFrozenRows(1);
    try {
      if (typeof SpreadsheetApp.newDataValidation === "function") {
        const roleRule = SpreadsheetApp.newDataValidation().requireValueInList(["USER", "DOSEN", "VERIFIER_PRODI", "VERIFIER_AKADEMIK"], true).build();
        const stRule = SpreadsheetApp.newDataValidation().requireValueInList(["ACTIVE", "PENDING"], true).build();
        sh.getRange("D2:D4005").setDataValidation(roleRule);
        sh.getRange("G2:G4005").setDataValidation(stRule);
      }
    } catch (_) {}
  }
  return sh;
}

function importUsersFromSheetTrigger() {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const sh = generateUserImportTemplateSheet_();
    const lastRow = sh.getLastRow();
    if (lastRow <= 1) return { inserted: 0, skipped: 0 };
    const vals = sh.getRange(2, 1, lastRow - 1, 8).getValues();
    const rowsIn = vals.map((r) => ({
      nama_lengkap: r[0],
      nim_nip: r[1],
      email: r[2],
      role_code: r[3],
      prodi_kode: r[4],
      password: r[5],
      status: r[6],
    }));
    const res = bulkImportUsersInternal_(rowsIn, "TRIGGER_SHEET", "SUPERADMIN");
    const statusCol = vals.map((r, i) => {
      if (!String(r[0] || "").trim() || !String(r[2] || "").trim()) return ["BARIS KOSONG"];
      return [res.rowStatuses[i] || "OK"];
    });
    sh.getRange(2, 8, statusCol.length, 1).setValues(statusCol);
    return res;
  } finally {
    lock.releaseLock();
  }
}
