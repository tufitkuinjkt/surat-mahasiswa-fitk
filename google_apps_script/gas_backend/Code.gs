/**
 * Google Apps Script Main Router (doGet, doPost, & google.script.run apiProxy)
 * Menyediakan API persuratan 100% kompatibel dengan frontend React JSX.
 */

function parseQueryString_(qs) {
  const out = {};
  if (!qs) return out;
  String(qs)
    .replace(/^\?/, "")
    .split("&")
    .forEach((pair) => {
      if (!pair) return;
      const idx = pair.indexOf("=");
      if (idx < 0) out[decodeURIComponent(pair)] = "";
      else out[decodeURIComponent(pair.slice(0, idx))] = decodeURIComponent(pair.slice(idx + 1).replace(/\+/g, " "));
    });
  return out;
}

function getBaseWebAppUrl_() {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty(PROP_KEYS.WEBAPP_URL);
  if (saved) return saved.replace(/\/$/, "");
  try {
    return ScriptApp.getService().getUrl().replace(/\/$/, "");
  } catch (_) {
    return "https://script.google.com";
  }
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  // Direct HTTP API route: ?route=/api/...
  if (params.route) {
    const res = handleApiRequest_("GET", params.route, params, {}, params.token || "");
    return jsonOut_(res.data);
  }
  // If HTML bundle named "index" exists inside GAS project, serve SPA
  try {
    return HtmlService.createHtmlOutputFromFile("index")
      .setTitle("Persuratan Digital FITK UIN Jakarta")
      .addMetaTag("viewport", "width=device-width, initial-scale=1")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (_) {
    return jsonOut_({
      ok: true,
      service: "Persuratan Digital FITK - Google Apps Script Backend",
      hint: "Gunakan POST Web App URL atau google.script.run.apiProxy(...) dari frontend React.",
    });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || "{}";
    const req = JSON.parse(raw);
    const method = (req.method || "POST").toUpperCase();
    const path = req.path || "/";
    const query = parseQueryString_(req.query || "");
    const res = handleApiRequest_(method, path, query, req.body || {}, req.token || "");
    return jsonOut_(res.data);
  } catch (err) {
    return jsonOut_({ error: err.message || String(err) });
  }
}

/**
 * Bridge untuk React yang di-host di dalam GAS HtmlService via google.script.run.apiProxy(...)
 */
function apiProxy(reqJson) {
  const req = typeof reqJson === "string" ? JSON.parse(reqJson) : reqJson;
  const res = handleApiRequest_(
    (req.method || "GET").toUpperCase(),
    req.path || "/",
    parseQueryString_(req.query || ""),
    req.body || {},
    req.token || ""
  );
  return JSON.stringify(res.data);
}

// Cache wilayah tree JSON stored inside _SYSTEM_TEMPLATES Drive folder
let _WILAYAH_TREE_MEM = null;
function getWilayahTree_() {
  if (_WILAYAH_TREE_MEM) return _WILAYAH_TREE_MEM;
  try {
    const { system } = getDriveFolders_();
    const files = system.getFilesByName("wilayah_tree_seed.json");
    if (files.hasNext()) {
      _WILAYAH_TREE_MEM = JSON.parse(files.next().getBlob().getDataAsString("UTF-8"));
      return _WILAYAH_TREE_MEM;
    }
  } catch (_) {}
  // Fallback to MASTER_WILAYAH sheet
  const rows = sheetAll_(SHEETS.MASTER_WILAYAH);
  const tree = {};
  rows.forEach((r) => {
    if (!tree[r.nama_prov]) tree[r.nama_prov] = {};
    if (!tree[r.nama_prov][r.nama_kab]) tree[r.nama_prov][r.nama_kab] = {};
    if (!tree[r.nama_prov][r.nama_kab][r.nama_kec]) tree[r.nama_prov][r.nama_kab][r.nama_kec] = [];
    tree[r.nama_prov][r.nama_kab][r.nama_kec].push(r.nama_kel);
  });
  _WILAYAH_TREE_MEM = tree;
  return tree;
}

function hydrateLetters_(onlyActive) {
  const rawLetters = sheetAll_(SHEETS.LETTER_TYPES).filter((l) => !onlyActive || l.status === "Aktif");
  const allFields = sheetAll_(SHEETS.FORM_FIELDS);
  const allCols = sheetAll_(SHEETS.FORM_TABLE_COLUMNS);

  return rawLetters.map((lt) => {
    const fields = allFields
      .filter((f) => Number(f.letter_id) === Number(lt.id) && (!onlyActive || f.status === "Aktif"))
      .sort((a, b) => Number(a.order_no) - Number(b.order_no))
      .map((fl) => ({
        ...fl,
        columns:
          fl.category === "COLUMN_GROUP"
            ? allCols
                .filter((c) => Number(c.field_id) === Number(fl.id))
                .sort((a, b) => Number(a.order_no) - Number(b.order_no))
            : [],
      }));
    return { ...lt, fields };
  });
}

function saveLetterFields_(letterId, fields) {
  (fields || []).forEach((f, idx) => {
    const label = String(f.label || `Field ${idx + 1}`).trim();
    const pkey = String(f.placeholder_key || label).trim();
    const cat = String(f.category || "TEXT").toUpperCase();
    const savedField = sheetAppend_(SHEETS.FORM_FIELDS, {
      letter_id: letterId,
      order_no: idx + 1,
      label,
      placeholder_key: pkey,
      category: cat,
      sub_type: f.sub_type || "SHORT_TEXT",
      text_case: f.text_case || "NONE",
      is_number_only: f.is_number_only ? 1 : 0,
      min_digit: f.min_digit !== undefined && f.min_digit !== "" ? Number(f.min_digit) : "",
      max_digit: f.max_digit !== undefined && f.max_digit !== "" ? Number(f.max_digit) : "",
      input_format: f.input_format || "PLAIN",
      is_required: f.is_required === undefined || f.is_required ? 1 : 0,
      error_message: f.error_message || `${label} wajib diisi`,
      input_placeholder: f.input_placeholder || "",
      options_source: f.options_source || "CUSTOM",
      master_code: f.master_code || "",
      cascade_parent_key: f.cascade_parent_key || "",
      allow_other: f.allow_other ? 1 : 0,
      custom_options_json: JSON.stringify(f.custom_options || parseJsonSafe_(f.custom_options_json, [])),
      allowed_extensions: f.allowed_extensions || "pdf,png,jpg,jpeg",
      max_file_size_mb: Number(f.max_file_size_mb || 2.0),
      file_prefix: f.file_prefix || "FILE",
      prefill_key: f.prefill_key || "",
      status: f.status || "Aktif",
    });

    if (cat === "COLUMN_GROUP") {
      (f.columns || []).forEach((col, cIdx) => {
        const rawOpts = col.custom_options || parseJsonSafe_(col.custom_options_json, []);
        sheetAppend_(SHEETS.FORM_TABLE_COLUMNS, {
          field_id: savedField.id,
          letter_id: letterId,
          order_no: cIdx + 1,
          col_header: col.col_header || `Kolom ${cIdx + 1}`,
          sub_type: col.sub_type || "SHORT_TEXT",
          text_case: col.text_case || "NONE",
          is_number_only: col.is_number_only ? 1 : 0,
          min_digit: col.min_digit !== undefined && col.min_digit !== "" ? Number(col.min_digit) : "",
          max_digit: col.max_digit !== undefined && col.max_digit !== "" ? Number(col.max_digit) : "",
          options_source: col.options_source || "CUSTOM",
          master_code: col.master_code || "",
          cascade_parent_col_header: col.cascade_parent_col_header || "",
          allow_other: col.allow_other ? 1 : 0,
          custom_options_json: JSON.stringify(rawOpts),
          input_format: col.input_format || "PLAIN",
          is_required: col.is_required === undefined || col.is_required ? 1 : 0,
        });
      });
    }
  });
}

function handleApiRequest_(method, path, query, body, token) {
  const baseUrl = getBaseWebAppUrl_();

  // --- AUTH ---
  if (path === "/api/auth/login" && method === "POST") return handleLogin_(body);
  if (path === "/api/auth/register" && method === "POST") return handleRegister_(body);
  if (path === "/api/auth/forgot-password" && method === "POST") return handleForgotPassword_(body, baseUrl);
  if (path === "/api/auth/reset-password" && method === "POST") return handleResetPassword_(body);

  if (path === "/api/auth/me" && method === "GET") {
    const u = getAuthUserFromToken_(token);
    if (!u) return { status: 401, data: { error: "Belum login atau sesi berakhir." } };
    return { status: 200, data: { user: u } };
  }

  // --- PUBLIC MASTERS & CATALOG ---
  if (path === "/api/masters/public" && method === "GET") {
    const prodi = sheetAll_(SHEETS.MASTER_PRODI).filter((p) => p.status === "Aktif");
    const kaprodi = sheetAll_(SHEETS.MASTER_KAPRODI).filter((k) => k.status === "Aktif");
    const dosen = sheetAll_(SHEETS.MASTER_DOSEN);
    const pejabat = sheetAll_(SHEETS.MASTER_PEJABAT);
    const cmRows = sheetAll_(SHEETS.CUSTOM_MASTERS);
    const cmItemsAll = sheetAll_(SHEETS.CUSTOM_MASTER_ITEMS);
    const customMasters = {};
    cmRows.forEach((cm) => {
      const items = cmItemsAll
        .filter((it) => Number(it.master_id) === Number(cm.id) && Number(it.is_active) === 1)
        .map((it) => ({ id: it.id, ...parseJsonSafe_(it.data_json, {}) }));
      customMasters[cm.master_code] = {
        id: cm.id,
        code: cm.master_code,
        name: cm.master_name,
        description: cm.description,
        columns: parseJsonSafe_(cm.columns_json, ["Nama"]),
        is_system: Boolean(Number(cm.is_system)),
        items,
      };
    });
    const regUsersCount = sheetAll_(SHEETS.USERS).filter((usr) => usr.role_code === "USER").length;
    return {
      status: 200,
      data: {
        prodi,
        kaprodi,
        dosen,
        pejabat,
        custom_masters: customMasters,
        registered_users_count: regUsersCount,
      },
    };
  }

  if (path === "/api/masters/wilayah" && method === "GET") {
    const tree = getWilayahTree_();
    const lvl = String(query.level || "prov").toLowerCase();
    const prov = query.prov || "";
    const kab = query.kab || "";
    const kec = query.kec || "";
    let items = [];
    if (lvl === "prov") items = Object.keys(tree).sort();
    else if (lvl === "kab" && tree[prov]) items = Object.keys(tree[prov]).sort();
    else if (lvl === "kec" && tree[prov] && tree[prov][kab]) items = Object.keys(tree[prov][kab]).sort();
    else if (tree[prov] && tree[prov][kab] && tree[prov][kab][kec]) items = tree[prov][kab][kec].slice().sort();
    return { status: 200, data: { items } };
  }

  if (path === "/api/masters/wilayah/search" && method === "GET") {
    const q = String(query.q || "").trim().toLowerCase();
    const tree = getWilayahTree_();
    const rows = [];
    let total = 0;
    Object.keys(tree).forEach((p) => {
      Object.keys(tree[p]).forEach((kb) => {
        Object.keys(tree[p][kb]).forEach((kc) => {
          tree[p][kb][kc].forEach((kl) => {
            if (!q || `${p} ${kb} ${kc} ${kl}`.toLowerCase().includes(q)) {
              total += 1;
              if (rows.length < 25) {
                rows.push({ nama_prov: p, nama_kab: kb, nama_kec: kc, nama_kel: kl });
              }
            }
          });
        });
      });
    });
    return { status: 200, data: { rows, total, page: 1 } };
  }

  if (path === "/api/letters" && method === "GET") {
    return { status: 200, data: { letters: hydrateLetters_(true) } };
  }

  if (path === "/api/public/tracking" && method === "GET") {
    const q = String(query.q || "").trim().toUpperCase();
    if (!q) return { status: 400, data: { error: "Masukkan Nomor Ajuan atau Nomor Surat." } };
    const sub = sheetAll_(SHEETS.SUBMISSIONS).find(
      (s) => String(s.nomor_ajuan).toUpperCase() === q || String(s.nomor_surat_resmi).toUpperCase() === q
    );
    if (!sub) return { status: 404, data: { error: `Pengajuan dengan nomor '${query.q}' tidak ditemukan.` } };
    const lt = sheetAll_(SHEETS.LETTER_TYPES).find((l) => Number(l.id) === Number(sub.letter_id)) || {};
    return {
      status: 200,
      data: {
        tracking: {
          nomor_ajuan: sub.nomor_ajuan,
          nomor_surat_resmi: sub.nomor_surat_resmi,
          nama_surat: lt.nama_surat || sub.letter_code,
          kode: sub.letter_code,
          nama_pemohon: sub.nama_pemohon,
          nim_pemohon: sub.nim_pemohon,
          prodi_nama: sub.prodi_nama,
          verifier_type: sub.verifier_type,
          requires_validation: Boolean(Number(lt.requires_validation)),
          status_verifikasi: sub.status_verifikasi,
          status_surat: sub.status_surat,
          catatan: sub.catatan,
          tanggal_surat: sub.tanggal_surat,
          created_at: sub.created_at,
          updated_at: sub.updated_at,
          pdf_url: sub.pdf_drive_url || "",
          view_url: sub.status_surat === "Surat Terbit" ? `/?page=surat&no=${encodeURIComponent(sub.nomor_ajuan)}&sig=${sub.qr_sig}` : "",
        },
      },
    };
  }

  if (path === "/api/public/surat" && method === "GET") {
    const no = String(query.no || "").trim();
    const sig = String(query.sig || "").trim();
    const sub = sheetAll_(SHEETS.SUBMISSIONS).find((s) => s.nomor_ajuan === no);
    if (!sub) return { status: 404, data: { error: "Surat tidak ditemukan." } };
    const lt = sheetAll_(SHEETS.LETTER_TYPES).find((l) => Number(l.id) === Number(sub.letter_id)) || {};
    const payload = parseJsonSafe_(sub.payload_json, {});
    const tablesRaw = parseJsonSafe_(sub.table_rows_json, {});
    const tables = Array.isArray(tablesRaw) ? (tablesRaw.length ? { "Tabel Lampiran": tablesRaw } : {}) : tablesRaw;
    const resolved = resolveProdiAndKaprodi_(payload, sub.prodi_id);
    let signer = { a_n: "a.n. Dekan", jabatan: "", nama: "", nip: "-", ttd_asset: "" };
    if (lt.pejabat_kode === "KAPRODI") {
      signer = {
        a_n: "a.n. Dekan",
        jabatan: `Ketua Program Studi ${sub.prodi_nama}`,
        nama: resolved.kapInfo.nama_kaprodi,
        nip: resolved.kapInfo.nip_kaprodi,
        ttd_asset: "",
      };
    } else {
      const pej = sheetAll_(SHEETS.MASTER_PEJABAT).find((p) => p.kode === lt.pejabat_kode);
      if (pej) {
        signer = { a_n: pej.a_n, jabatan: pej.jabatan, nama: pej.nama_pejabat, nip: pej.nip, ttd_asset: pej.ttd_asset };
      }
    }
    const isValid = sub.status_surat === "Surat Terbit";
    const sigOk = !sig || sig === sub.qr_sig;
    const validityStatus = isValid && sigOk ? "VALID" : !sigOk ? "INVALID_SIGNATURE" : "NOT_ISSUED";
    const viewUrl = `${baseUrl}/?page=surat&no=${encodeURIComponent(sub.nomor_ajuan)}&sig=${sub.qr_sig}`;
    return {
      status: 200,
      data: {
        surat: {
          nomor_ajuan: sub.nomor_ajuan,
          nomor_surat_resmi: sub.nomor_surat_resmi,
          nama_surat: lt.nama_surat || sub.letter_code,
          kode: lt.kode || sub.letter_code,
          theme_color_hex: lt.theme_color_hex || "#0D949E",
          accent_style: lt.accent_style || "RIBBON",
          signature_mode: lt.signature_mode || "TTD_STEMPEL",
          status_surat: sub.status_surat,
          validity_status: validityStatus,
          validity_days: Number(lt.validity_days || 0),
          expiry_date: "",
          tanggal_surat: sub.tanggal_surat,
          nama_pemohon: sub.nama_pemohon,
          nim_pemohon: sub.nim_pemohon,
          prodi_nama: sub.prodi_nama,
          jenjang: sub.jenjang,
          payload,
          tables,
          signer,
          qr_svg: generateQrSvgTag_(viewUrl),
          qr_url: viewUrl,
          pdf_url: sub.pdf_drive_url || "",
        },
      },
    };
  }

  if (path === "/api/email-outbox" && method === "GET") {
    const emails = sheetAll_(SHEETS.EMAIL_OUTBOX).slice(-60).reverse();
    return { status: 200, data: { emails } };
  }

  // --- AUTHENTICATED USER ROUTES ---
  const u = getAuthUserFromToken_(token);
  if (!u) return { status: 401, data: { error: "Silakan login terlebih dahulu." } };

  if (path === "/api/auth/logout" && method === "POST") {
    sheetDeleteBy_(SHEETS.SESSIONS, "token", token);
    return { status: 200, data: { ok: true } };
  }

  if (path === "/api/submissions/mine" && method === "GET") {
    const ltById = {};
    sheetAll_(SHEETS.LETTER_TYPES).forEach((l) => {
      ltById[l.id] = l;
    });
    const rows = sheetAll_(SHEETS.SUBMISSIONS)
      .filter((s) => Number(s.user_id) === Number(u.id) || String(s.email_pemohon).toLowerCase() === String(u.email).toLowerCase())
      .reverse()
      .map((s) => ({
        ...s,
        nama_surat: (ltById[s.letter_id] && ltById[s.letter_id].nama_surat) || s.letter_code,
        theme_color_hex: (ltById[s.letter_id] && ltById[s.letter_id].theme_color_hex) || "#0D949E",
        pdf_url: s.pdf_drive_url || "",
        view_url: s.status_surat === "Surat Terbit" ? `/?page=surat&no=${encodeURIComponent(s.nomor_ajuan)}&sig=${s.qr_sig}` : "",
      }));
    return { status: 200, data: { submissions: rows } };
  }

  if (path === "/api/submissions" && method === "POST") {
    const letter = sheetAll_(SHEETS.LETTER_TYPES).find(
      (l) => Number(l.id) === Number(body.letter_id) && l.status === "Aktif"
    );
    if (!letter) return { status: 404, data: { error: "Jenis surat tidak ditemukan atau nonaktif." } };
    const fields = sheetAll_(SHEETS.FORM_FIELDS).filter((f) => Number(f.letter_id) === Number(letter.id));
    const tableCols = sheetAll_(SHEETS.FORM_TABLE_COLUMNS).filter((c) => Number(c.letter_id) === Number(letter.id));

    const valRes = validateAndNormalizeSubmission_(
      letter,
      fields,
      tableCols,
      body.payload || {},
      body.table_rows || {},
      body.files || {},
      []
    );
    if (valRes.error) return { status: 400, data: { error: valRes.error } };

    const cp = valRes.cleanPayload;
    const namaPemohon = String(cp["Nama Lengkap"] || cp["Nama"] || u.nama_lengkap).trim();
    const nimPemohon = String(cp["NIM Mahasiswa"] || cp["NIM"] || u.nim_nip || "0000").trim();
    const emailPemohon = String(cp["Email Aktif"] || u.email).trim().toLowerCase();
    const resolved = resolveProdiAndKaprodi_(cp, u.prodi_id);

    const existingSubs = sheetAll_(SHEETS.SUBMISSIONS);
    let cnt = existingSubs.filter((s) => s.letter_code === letter.kode).length + 1;
    let nomorAjuan = `${letter.kode}-${safeFsName_(nimPemohon, 14)}-${String(cnt).padStart(3, "0")}`;
    while (existingSubs.some((s) => s.nomor_ajuan === nomorAjuan)) {
      cnt += 1;
      nomorAjuan = `${letter.kode}-${safeFsName_(nimPemohon, 14)}-${String(cnt).padStart(3, "0")}`;
    }

    // Save uploaded files into _STAGING/{nomorAjuan} on Google Drive
    const savedFiles = [];
    if (valRes.stagedFiles.length > 0) {
      const { staging } = getDriveFolders_();
      const stageFolder = getOrCreateChildFolder_(staging, safeFsName_(nomorAjuan, 40));
      const tsTag = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd_HHmmss");
      valRes.stagedFiles.forEach((fitem) => {
        const sName = `${safeFsName_(fitem.prefix, 16)}_${safeFsName_(nimPemohon, 14)}_${tsTag}.${fitem.ext || "bin"}`;
        const saved = saveBase64UploadToDrive_(stageFolder, sName, fitem.base64);
        savedFiles.push({
          field_key: fitem.field_key,
          label: fitem.label,
          original_name: fitem.original_name,
          ext: fitem.ext,
          prefix: fitem.prefix,
          size_bytes: saved.size_bytes,
          saved_name: sName,
          drive_file_id: saved.drive_file_id,
          drive_url: saved.drive_url,
          rel_path: `_STAGING/${nomorAjuan}/${sName}`,
        });
      });
    }

    const reqVal = Boolean(Number(letter.requires_validation));
    const vtype = reqVal ? letter.verifier_type : "NONE";
    const initVerif = reqVal && vtype === "PRODI" ? "Menunggu Verifikasi Prodi" : reqVal ? "Menunggu Verifikasi" : "Diterima";
    const initSurat = reqVal ? "Menunggu Verifikasi" : "Proses Cetak";
    const qrSig = makeQrSig_(nomorAjuan);

    const newSub = sheetAppend_(SHEETS.SUBMISSIONS, {
      nomor_ajuan: nomorAjuan,
      letter_id: letter.id,
      letter_code: letter.kode,
      user_id: u.id,
      email_pemohon: emailPemohon,
      nama_pemohon: namaPemohon,
      nim_pemohon: nimPemohon,
      prodi_id: resolved.prodiId,
      prodi_nama: resolved.prodiNama,
      jenjang: resolved.jenjang,
      verifier_type: vtype,
      assigned_prodi_id: vtype === "PRODI" ? resolved.prodiId : "",
      status_verifikasi: initVerif,
      status_surat: initSurat,
      qr_sig: qrSig,
      payload_json: JSON.stringify(cp),
      table_rows_json: JSON.stringify(valRes.cleanTables),
      files_json: JSON.stringify(savedFiles),
      revision_count: 0,
      created_at: nowStr_(),
      updated_at: nowStr_(),
    });
    logAudit_(u.email, u.role_code, "SUBMIT_LETTER", nomorAjuan, `${letter.kode} (validasi=${reqVal})`);

    if (!reqVal) {
      const pub = finalizeAndPublishLetter_(newSub.id, letter, baseUrl, "SYSTEM_AUTO_APPROVE");
      return {
        status: 201,
        data: {
          ...pub,
          requires_validation: false,
          verifier_type: "NONE",
          status_surat: "Surat Terbit",
          message: "Surat tanpa validasi berhasil diterbitkan otomatis ke Google Drive & dikirim ke email!",
        },
      };
    }

    return {
      status: 201,
      data: {
        nomor_ajuan: nomorAjuan,
        requires_validation: true,
        verifier_type: vtype,
        status_surat: initSurat,
        message: `Pengajuan ${nomorAjuan} berhasil dikirim ke antrean verifikasi (${vtype}).`,
      },
    };
  }

  const mRev = path.match(/^\/api\/submissions\/([^/]+)\/revise$/);
  if (mRev && method === "POST") {
    const noAj = decodeURIComponent(mRev[1]);
    const sub = sheetAll_(SHEETS.SUBMISSIONS).find((s) => s.nomor_ajuan === noAj);
    if (!sub || (Number(sub.user_id) !== Number(u.id) && u.role_code !== "SUPERADMIN")) {
      return { status: 404, data: { error: "Pengajuan tidak ditemukan." } };
    }
    if (sub.status_surat !== "Silahkan Revisi") {
      return { status: 400, data: { error: "Hanya pengajuan berstatus 'Silahkan Revisi' yang dapat direvisi." } };
    }
    const letter = sheetAll_(SHEETS.LETTER_TYPES).find((l) => Number(l.id) === Number(sub.letter_id));
    const fields = sheetAll_(SHEETS.FORM_FIELDS).filter((f) => Number(f.letter_id) === Number(letter.id));
    const tableCols = sheetAll_(SHEETS.FORM_TABLE_COLUMNS).filter((c) => Number(c.letter_id) === Number(letter.id));
    const existingFiles = parseJsonSafe_(sub.files_json, []);

    const valRes = validateAndNormalizeSubmission_(
      letter,
      fields,
      tableCols,
      body.payload || {},
      body.table_rows || {},
      body.files || {},
      existingFiles
    );
    if (valRes.error) return { status: 400, data: { error: valRes.error } };

    const cp = valRes.cleanPayload;
    const nimP = String(cp["NIM Mahasiswa"] || sub.nim_pemohon || "0000").trim();
    const resolved = resolveProdiAndKaprodi_(cp, sub.prodi_id);

    const savedFiles = [];
    const { staging } = getDriveFolders_();
    const stageFolder = getOrCreateChildFolder_(staging, safeFsName_(noAj, 40));
    const tsTag = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd_HHmmss");
    valRes.stagedFiles.forEach((fitem) => {
      if (fitem.base64) {
        const sName = `${safeFsName_(fitem.prefix, 16)}_${safeFsName_(nimP, 14)}_${tsTag}.${fitem.ext || "bin"}`;
        const saved = saveBase64UploadToDrive_(stageFolder, sName, fitem.base64);
        savedFiles.push({
          field_key: fitem.field_key,
          label: fitem.label,
          original_name: fitem.original_name,
          ext: fitem.ext,
          prefix: fitem.prefix,
          size_bytes: saved.size_bytes,
          saved_name: sName,
          drive_file_id: saved.drive_file_id,
          drive_url: saved.drive_url,
          rel_path: `_STAGING/${noAj}/${sName}`,
        });
      } else {
        savedFiles.push(fitem);
      }
    });

    const vtype = Number(letter.requires_validation) ? letter.verifier_type : "NONE";
    sheetUpdateBy_(SHEETS.SUBMISSIONS, "id", sub.id, {
      nama_pemohon: String(cp["Nama Lengkap"] || sub.nama_pemohon),
      nim_pemohon: nimP,
      prodi_id: resolved.prodiId,
      prodi_nama: resolved.prodiNama,
      jenjang: resolved.jenjang,
      assigned_prodi_id: vtype === "PRODI" ? resolved.prodiId : "",
      status_verifikasi: vtype === "PRODI" ? "Menunggu Verifikasi Prodi" : "Menunggu Verifikasi",
      status_surat: "Menunggu Verifikasi",
      payload_json: JSON.stringify(cp),
      table_rows_json: JSON.stringify(valRes.cleanTables),
      files_json: JSON.stringify(savedFiles),
      revision_count: Number(sub.revision_count || 0) + 1,
      updated_at: nowStr_(),
    });
    logAudit_(u.email, u.role_code, "REVISE_SUBMIT", noAj, "Perbaikan dikirim ulang");
    return { status: 200, data: { message: "Perbaikan berhasil dikirim ulang ke verifikator." } };
  }

  // --- VERIFIER ---
  if (path === "/api/verifier/queue" && method === "GET") {
    if (!["SUPERADMIN", "VERIFIER_AKADEMIK", "VERIFIER_PRODI"].includes(u.role_code)) {
      return { status: 403, data: { error: "Akses ditolak." } };
    }
    const ltById = {};
    sheetAll_(SHEETS.LETTER_TYPES).forEach((l) => {
      ltById[l.id] = l;
    });
    let rows = sheetAll_(SHEETS.SUBMISSIONS);
    if (u.role_code === "VERIFIER_AKADEMIK") rows = rows.filter((s) => s.verifier_type === "AKADEMIK");
    else if (u.role_code === "VERIFIER_PRODI") {
      rows = rows.filter((s) => s.verifier_type === "PRODI" && Number(s.assigned_prodi_id) === Number(u.prodi_id || -1));
    }
    rows.sort((a, b) => {
      const pa = a.status_surat === "Menunggu Verifikasi" ? 0 : 1;
      const pb = b.status_surat === "Menunggu Verifikasi" ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return Number(b.id) - Number(a.id);
    });
    const out = rows.map((r) => ({
      ...r,
      nama_surat: (ltById[r.letter_id] && ltById[r.letter_id].nama_surat) || r.letter_code,
      payload: parseJsonSafe_(r.payload_json, {}),
      table_rows: parseJsonSafe_(r.table_rows_json, {}),
      files: parseJsonSafe_(r.files_json, []),
      pdf_url: r.pdf_drive_url || "",
      view_url: r.status_surat === "Surat Terbit" ? `/?page=surat&no=${encodeURIComponent(r.nomor_ajuan)}&sig=${r.qr_sig}` : "",
    }));
    return { status: 200, data: { queue: out } };
  }

  if (path === "/api/verifier/decide" && method === "POST") {
    if (!["SUPERADMIN", "VERIFIER_AKADEMIK", "VERIFIER_PRODI"].includes(u.role_code)) {
      return { status: 403, data: { error: "Anda tidak memiliki izin verifikasi." } };
    }
    const noAj = String(body.nomor_ajuan || "").trim();
    const decision = String(body.decision || "").trim();
    const catatan = String(body.catatan || "").trim();
    if (!["Diterima", "Revisi", "Ditolak"].includes(decision)) {
      return { status: 400, data: { error: "Keputusan harus Diterima, Revisi, atau Ditolak." } };
    }
    const sub = sheetAll_(SHEETS.SUBMISSIONS).find((s) => s.nomor_ajuan === noAj);
    if (!sub) return { status: 404, data: { error: "Pengajuan tidak ditemukan." } };
    if (u.role_code === "VERIFIER_PRODI" && Number(sub.assigned_prodi_id) !== Number(u.prodi_id)) {
      return { status: 403, data: { error: "Pengajuan ini bukan milik Program Studi Anda." } };
    }
    if ((decision === "Revisi" || decision === "Ditolak") && !catatan) {
      return { status: 400, data: { error: `Catatan wajib diisi jika status ${decision}.` } };
    }
    const letter = sheetAll_(SHEETS.LETTER_TYPES).find((l) => Number(l.id) === Number(sub.letter_id));
    if (decision === "Diterima") {
      sheetUpdateBy_(SHEETS.SUBMISSIONS, "id", sub.id, { catatan });
      const res = finalizeAndPublishLetter_(sub.id, letter, baseUrl, u.email);
      logAudit_(u.email, u.role_code, "VERIFY_APPROVE", noAj, `Terbit: ${res.nomor_surat_resmi}`);
      return { status: 200, data: { message: `Pengajuan disetujui, surat terbit (${res.nomor_surat_resmi}) & email dikirim!`, ...res } };
    }
    const stSurat = decision === "Revisi" ? "Silahkan Revisi" : "Ditolak";
    sheetUpdateBy_(SHEETS.SUBMISSIONS, "id", sub.id, {
      status_verifikasi: decision,
      status_surat: stSurat,
      catatan,
      verified_by: u.email,
      verified_at: nowStr_(),
      updated_at: nowStr_(),
    });
    const evars = {
      "Nama Lengkap": sub.nama_pemohon,
      "NIM Mahasiswa": sub.nim_pemohon,
      "Nomor Ajuan": sub.nomor_ajuan,
      Catatan: catatan,
    };
    const subj = renderTemplateVars_(
      decision === "Revisi"
        ? letter.email_subject_revision || `[Revisi] ${letter.nama_surat} - {{Nomor Ajuan}}`
        : letter.email_subject_rejected || `[Ditolak] ${letter.nama_surat} - {{Nomor Ajuan}}`,
      evars
    );
    const ebody = renderTemplateVars_(
      decision === "Revisi"
        ? letter.email_body_revision || "Silakan revisi: {{Catatan}}"
        : letter.email_body_rejected || "Maaf ajuan ditolak: {{Catatan}}",
      evars
    );
    sendEmailAndLog_(sub.email_pemohon, subj, ebody, decision, sub.nomor_ajuan);
    logAudit_(u.email, u.role_code, `VERIFY_${decision.toUpperCase()}`, noAj, catatan);
    return { status: 200, data: { message: `Status diubah menjadi ${stSurat} & email notifikasi dikirim.` } };
  }

  // --- SUPERADMIN ROUTES ---
  if (path.startsWith("/api/admin/")) {
    if (u.role_code !== "SUPERADMIN") {
      return { status: 403, data: { error: "Khusus Superadmin." } };
    }

    if (path === "/api/admin/stats" && method === "GET") {
      const indukList = sheetAll_(SHEETS.NOMOR_INDUK_SURAT).slice().sort((a, b) => Number(b.nomor_urut) - Number(a.nomor_urut));
      const lastInduk = indukList.length ? Number(indukList[0].nomor_urut) : 227;
      const subs = sheetAll_(SHEETS.SUBMISSIONS);
      return {
        status: 200,
        data: {
          total_letters: sheetAll_(SHEETS.LETTER_TYPES).length,
          total_users: sheetAll_(SHEETS.USERS).length,
          total_submissions: subs.length,
          pending_count: subs.filter((s) => s.status_surat === "Menunggu Verifikasi").length,
          last_nomor_induk: lastInduk,
          nomor_induk_list: indukList.slice(0, 30),
        },
      };
    }

    if (path === "/api/admin/drive-tree" && method === "GET") {
      const { root } = getDriveFolders_();
      const tree = [];
      const walk = (folder, relPath, depth) => {
        if (depth > 3) return;
        const files = [];
        const fit = folder.getFiles();
        while (fit.hasNext()) {
          const fl = fit.next();
          files.push({ name: fl.getName(), url: fl.getUrl(), size_bytes: fl.getSize() });
        }
        tree.push({ folder: relPath || folder.getName(), files });
        const dit = folder.getFolders();
        while (dit.hasNext()) {
          const subf = dit.next();
          walk(subf, relPath ? `${relPath}/${subf.getName()}` : subf.getName(), depth + 1);
        }
      };
      walk(root, "", 0);
      return { status: 200, data: { tree } };
    }

    if (path === "/api/admin/users" && method === "GET") {
      const users = sheetAll_(SHEETS.USERS).reverse().map(enrichUserRow_);
      const roles = sheetAll_(SHEETS.ROLES);
      return { status: 200, data: { users, roles } };
    }

    if (path === "/api/admin/users" && method === "POST") {
      const email = String(body.email || "").trim().toLowerCase();
      const nama = String(body.nama_lengkap || "").trim();
      if (!nama || !email) return { status: 400, data: { error: "Nama dan email wajib diisi." } };
      if (sheetAll_(SHEETS.USERS).some((x) => String(x.email).toLowerCase() === email)) {
        return { status: 400, data: { error: "Email sudah digunakan." } };
      }
      const { salt, hash } = hashPassword_(String(body.password || "fitk2026"));
      sheetAppend_(SHEETS.USERS, {
        nim_nip: String(body.nim_nip || "").trim(),
        nama_lengkap: nama,
        email,
        password_salt: salt,
        password_hash: hash,
        no_hp: String(body.no_hp || ""),
        prodi_id: body.prodi_id || "",
        role_code: body.role_code || "USER",
        status: "ACTIVE",
        created_at: nowStr_(),
      });
      logAudit_(u.email, u.role_code, "CREATE_USER", email, body.role_code || "USER");
      return { status: 201, data: { message: "Pengguna berhasil dibuat." } };
    }

    const mUid = path.match(/^\/api\/admin\/users\/(\d+)$/);
    if (mUid && method === "PUT") {
      sheetUpdateBy_(SHEETS.USERS, "id", Number(mUid[1]), {
        nama_lengkap: body.nama_lengkap,
        nim_nip: body.nim_nip || "",
        role_code: body.role_code || "USER",
        prodi_id: body.prodi_id || "",
        status: body.status || "ACTIVE",
      });
      logAudit_(u.email, u.role_code, "UPDATE_USER", mUid[1], `Role=${body.role_code}`);
      return { status: 200, data: { message: "Data pengguna diperbarui." } };
    }

    const mReset = path.match(/^\/api\/admin\/users\/(\d+)\/reset-password$/);
    if (mReset && method === "POST") {
      const uid = Number(mReset[1]);
      const targetU = sheetAll_(SHEETS.USERS).find((x) => Number(x.id) === uid);
      if (!targetU) return { status: 404, data: { error: "User tidak ditemukan." } };
      const newPwd = String(body.new_password || "").trim() || "fitk2026";
      const { salt, hash } = hashPassword_(newPwd);
      sheetUpdateBy_(SHEETS.USERS, "id", uid, { password_salt: salt, password_hash: hash });
      sendEmailAndLog_(targetU.email, "[Persuratan FITK] Reset Password oleh Admin", `Password baru Anda: ${newPwd}`, "Admin_Reset", "");
      return { status: 200, data: { message: `Password untuk ${targetU.email} telah direset.` } };
    }

    if (path === "/api/admin/roles" && method === "POST") {
      const rc = String(body.role_code || "").trim().toUpperCase().replace(/\s+/g, "_");
      const rn = String(body.role_name || "").trim();
      if (!rc || !rn) return { status: 400, data: { error: "Kode dan nama role wajib diisi." } };
      sheetAppend_(SHEETS.ROLES, {
        role_code: rc,
        role_name: rn,
        description: body.description || "",
        permissions_json: JSON.stringify(body.permissions || []),
        allowed_letter_codes_json: JSON.stringify(body.allowed_letter_codes || ["*"]),
        is_system: 0,
      });
      return { status: 201, data: { message: "Role baru berhasil dibuat." } };
    }

    if (path === "/api/admin/custom-masters" && method === "POST") {
      let mc = String(body.master_code || "").trim().toUpperCase().replace(/\s+/g, "_");
      if (!mc.startsWith("MASTER_")) mc = "MASTER_" + mc;
      const mn = String(body.master_name || "").trim();
      if (!mn) return { status: 400, data: { error: "Nama master wajib diisi." } };
      if (sheetAll_(SHEETS.CUSTOM_MASTERS).some((m) => m.master_code === mc)) {
        return { status: 400, data: { error: `Kode ${mc} sudah ada.` } };
      }
      sheetAppend_(SHEETS.CUSTOM_MASTERS, {
        master_code: mc,
        master_name: mn,
        description: body.description || "",
        columns_json: JSON.stringify(body.columns || ["Nama"]),
        is_system: 0,
        created_at: nowStr_(),
      });
      return { status: 201, data: { message: `Custom Master '${mn}' (${mc}) berhasil dibuat.` } };
    }

    const mCmi = path.match(/^\/api\/admin\/custom-masters\/(\d+)\/items$/);
    if (mCmi && method === "POST") {
      sheetAppend_(SHEETS.CUSTOM_MASTER_ITEMS, {
        master_id: Number(mCmi[1]),
        data_json: JSON.stringify(body.data || {}),
        is_active: 1,
        sort_order: 0,
      });
      return { status: 201, data: { message: "Data master ditambahkan." } };
    }

    const mCmiDel = path.match(/^\/api\/admin\/custom-masters\/items\/(\d+)$/);
    if (mCmiDel && method === "DELETE") {
      sheetDeleteBy_(SHEETS.CUSTOM_MASTER_ITEMS, "id", Number(mCmiDel[1]));
      return { status: 200, data: { message: "Item master dihapus." } };
    }

    if (path === "/api/admin/master/prodi" && method === "POST") {
      const jen = String(body.jenjang || "S1").trim();
      const nm = String(body.nama_prodi || "").trim();
      const sk = String(body.singkatan || "").trim().toUpperCase();
      const upperNm = sk ? `${nm.toUpperCase()} (${sk})` : nm.toUpperCase();
      sheetAppend_(SHEETS.MASTER_PRODI, {
        jenjang: jen,
        nama_prodi: nm,
        singkatan: sk,
        nama_lengkap_upper: upperNm,
        kaprodi_id: body.kaprodi_id || "",
        verifier_user_id: body.verifier_user_id || "",
        status: "Aktif",
      });
      return { status: 201, data: { message: "Prodi ditambahkan." } };
    }

    if (path === "/api/admin/master/kaprodi" && method === "POST") {
      sheetAppend_(SHEETS.MASTER_KAPRODI, {
        nama_kaprodi: body.nama_kaprodi,
        nip_nrp: body.nip_nrp,
        tugas_tambahan: body.tugas_tambahan,
        email: body.email || "",
        status: "Aktif",
      });
      return { status: 201, data: { message: "Kaprodi ditambahkan." } };
    }

    if (path === "/api/admin/master/dosen" && method === "POST") {
      sheetAppend_(SHEETS.MASTER_DOSEN, {
        nama_pegawai: body.nama_pegawai,
        status: body.status || "Aktif",
        kategori: body.kategori || "Dosen",
        jenis_kepegawaian: body.jenis_kepegawaian || "Dosen FITK",
      });
      return { status: 201, data: { message: "Dosen ditambahkan." } };
    }

    if (path === "/api/admin/parse-docx" && method === "POST") {
      const extRes = extractDocxPlaceholdersFromBytes_(body.base64);
      const { system } = getDriveFolders_();
      const tname = safeFsName_(body.name || "template.docx", 48);
      const blob = Utilities.newBlob(
        extRes.bytes,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        tname
      );
      const f = system.createFile(blob);
      return {
        status: 200,
        data: {
          placeholders: extRes.placeholders,
          preview_text: extRes.previewText,
          saved_name: tname,
          drive_file_id: f.getId(),
          drive_url: f.getUrl(),
        },
      };
    }

    if (path === "/api/admin/letters" && method === "GET") {
      return { status: 200, data: { letters: hydrateLetters_(false) } };
    }

    if (path === "/api/admin/letters" && method === "POST") {
      const kode = String(body.kode || "").trim().toUpperCase().replace(/\s+/g, "-");
      const nama = String(body.nama_surat || "").trim();
      if (!kode || !nama) return { status: 400, data: { error: "Kode dan Nama Surat wajib diisi." } };
      if (sheetAll_(SHEETS.LETTER_TYPES).some((l) => l.kode === kode)) {
        return { status: 400, data: { error: `Kode surat '${kode}' sudah digunakan.` } };
      }
      const reqVal = body.requires_validation === undefined || body.requires_validation ? 1 : 0;
      const vtype = reqVal ? body.verifier_type || "AKADEMIK" : "NONE";
      const tplBody = body.template_body || {
        title: nama.toUpperCase(),
        intro: ["Dekan Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta menerangkan bahwa:"],
        kv_keys: [],
        body: ["adalah benar civitas Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta."],
        tembusan: ["Dekan FITK;"],
        catatan: [],
      };
      const created = sheetAppend_(SHEETS.LETTER_TYPES, {
        kode,
        nama_surat: nama,
        kategori: body.kategori || "Custom",
        deskripsi: body.deskripsi || "",
        status: body.status || "Aktif",
        requires_validation: reqVal,
        verifier_type: vtype,
        nomor_ajuan_pattern: body.nomor_ajuan_pattern || "{{KODE}}-{{NIM}}-{{SEQ}}",
        nomor_surat_pattern: body.nomor_surat_pattern || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}",
        theme_color_hex: body.theme_color_hex || "#0D949E",
        accent_style: body.accent_style || "RIBBON",
        signature_mode: body.signature_mode || "TTD_STEMPEL",
        pejabat_kode: body.pejabat_kode || "KABAG_TU",
        layout_type: body.layout_type || "SURAT_KETERANGAN",
        template_source_type: body.template_source_type || "UPLOAD",
        template_link: body.template_link || "",
        template_doc_name: body.template_doc_name || "",
        template_body_json: JSON.stringify(tplBody),
        folder_besar: body.folder_besar || FOLDER_BESAR_DEFAULT,
        subfolder_pattern: body.subfolder_pattern || "{{NOMOR_AJUAN}} - {{NAMA}}",
        validity_days: Number(body.validity_days || 0),
        email_subject_approved: body.email_subject_approved || `[Terbit] ${nama} - {{Nomor Ajuan}}`,
        email_body_approved: body.email_body_approved || `Yth. {{Nama Lengkap}},\n\n${nama} Anda telah terbit.\nLink PDF: {{Link PDF}}\nView Surat: {{Link View Surat}}`,
        email_subject_revision: body.email_subject_revision || `[Revisi] ${nama} - {{Nomor Ajuan}}`,
        email_body_revision: body.email_body_revision || "Mohon revisi ajuan Anda: {{Catatan}}",
        email_subject_rejected: body.email_subject_rejected || `[Ditolak] ${nama} - {{Nomor Ajuan}}`,
        email_body_rejected: body.email_body_rejected || "Maaf ajuan Anda ditolak: {{Catatan}}",
        created_at: nowStr_(),
        updated_at: nowStr_(),
      });
      saveLetterFields_(created.id, body.fields || []);
      logAudit_(u.email, u.role_code, "CREATE_LETTER_TYPE", kode, nama);
      return { status: 201, data: { id: created.id, message: `Jenis surat '${nama}' berhasil dibuat!` } };
    }

    const mLid = path.match(/^\/api\/admin\/letters\/(\d+)$/);
    if (mLid && method === "PUT") {
      const lid = Number(mLid[1]);
      const reqVal = body.requires_validation === undefined || body.requires_validation ? 1 : 0;
      const vtype = reqVal ? body.verifier_type || "AKADEMIK" : "NONE";
      const patch = {
        nama_surat: body.nama_surat,
        kategori: body.kategori || "Umum",
        deskripsi: body.deskripsi || "",
        status: body.status || "Aktif",
        requires_validation: reqVal,
        verifier_type: vtype,
        nomor_surat_pattern: body.nomor_surat_pattern || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}",
        theme_color_hex: body.theme_color_hex || "#0D949E",
        accent_style: body.accent_style || "RIBBON",
        signature_mode: body.signature_mode || "TTD_STEMPEL",
        pejabat_kode: body.pejabat_kode || "KABAG_TU",
        layout_type: body.layout_type || "SURAT_KETERANGAN",
        template_source_type: body.template_source_type || "UPLOAD",
        template_link: body.template_link || "",
        template_doc_name: body.template_doc_name || "",
        folder_besar: body.folder_besar || FOLDER_BESAR_DEFAULT,
        subfolder_pattern: body.subfolder_pattern || "{{NOMOR_AJUAN}} - {{NAMA}}",
        validity_days: Number(body.validity_days || 0),
        email_subject_approved: body.email_subject_approved || "",
        email_body_approved: body.email_body_approved || "",
        email_subject_revision: body.email_subject_revision || "",
        email_body_revision: body.email_body_revision || "",
        email_subject_rejected: body.email_subject_rejected || "",
        email_body_rejected: body.email_body_rejected || "",
        updated_at: nowStr_(),
      };
      if (body.template_body !== undefined) {
        patch.template_body_json = JSON.stringify(body.template_body);
      }
      sheetUpdateBy_(SHEETS.LETTER_TYPES, "id", lid, patch);
      if (Array.isArray(body.fields)) {
        sheetDeleteBy_(SHEETS.FORM_TABLE_COLUMNS, "letter_id", lid);
        sheetDeleteBy_(SHEETS.FORM_FIELDS, "letter_id", lid);
        saveLetterFields_(lid, body.fields);
      }
      logAudit_(u.email, u.role_code, "UPDATE_LETTER_TYPE", String(lid), body.nama_surat || "");
      return { status: 200, data: { message: "Konfigurasi surat & form berhasil disimpan!" } };
    }
  }

  return { status: 404, data: { error: `Endpoint ${method} ${path} tidak ditemukan.` } };
}
