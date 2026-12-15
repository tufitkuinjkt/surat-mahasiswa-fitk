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
    const props = PropertiesService.getScriptProperties();
    const cachedFileId = props.getProperty("FITK_WILAYAH_FILE_ID");
    if (cachedFileId) {
      try {
        _WILAYAH_TREE_MEM = JSON.parse(DriveApp.getFileById(cachedFileId).getBlob().getDataAsString("UTF-8"));
        return _WILAYAH_TREE_MEM;
      } catch (_) {}
    }
    const { system } = getDriveFolders_();
    const files = system.getFilesByName("wilayah_tree_seed.json");
    if (files.hasNext()) {
      const f = files.next();
      try {
        props.setProperty("FITK_WILAYAH_FILE_ID", f.getId());
      } catch (_) {}
      _WILAYAH_TREE_MEM = JSON.parse(f.getBlob().getDataAsString("UTF-8"));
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

function buildMastersPublicGas_() {
  const cached = cacheGetJson_("fitk_masters_pub_v1");
  if (cached) return cached;
  const prodi = sheetAll_(SHEETS.MASTER_PRODI).filter(
    (p) => !p.status || String(p.status).trim().toLowerCase() === "aktif"
  );
  const kaprodi = sheetAll_(SHEETS.MASTER_KAPRODI).filter(
    (k) => !k.status || String(k.status).trim().toLowerCase() === "aktif"
  );
  const dosen = sheetAll_(SHEETS.MASTER_DOSEN);
  const pejabat = sheetAll_(SHEETS.MASTER_PEJABAT);
  const cmRows = sheetAll_(SHEETS.CUSTOM_MASTERS);
  const cmItemsAll = sheetAll_(SHEETS.CUSTOM_MASTER_ITEMS);
  const customMasters = {};
  cmRows.forEach((cm) => {
    const colsArr = parseJsonSafe_(cm.columns_json, ["Nama"]);
    const col0 = colsArr[0] || "Nama";
    const items = cmItemsAll
      .filter((it) => Number(it.master_id) === Number(cm.id) && (it.is_active === "" || Number(it.is_active) !== 0))
      .map((it) => {
        let obj = parseJsonSafe_(it.data_json, null);
        if (!obj || typeof obj !== "object") {
          obj = { [col0]: String(it.data_json || "") };
        }
        return { id: it.id, ...obj };
      });
    customMasters[cm.master_code] = {
      id: cm.id,
      code: cm.master_code,
      name: cm.master_name,
      description: cm.description,
      columns: colsArr,
      is_system: Boolean(Number(cm.is_system)),
      items,
    };
  });
  const regUsersCount = sheetAll_(SHEETS.USERS).filter((usr) => usr.role_code === "USER").length;
  const res = {
    prodi,
    kaprodi,
    dosen,
    pejabat,
    custom_masters: customMasters,
    registered_users_count: regUsersCount,
  };
  cachePutJson_("fitk_masters_pub_v1", res, 600);
  return res;
}

function getActiveLettersCachedGas_() {
  const cached = cacheGetJson_("fitk_letters_pub_v1");
  if (cached) return cached;
  const letters = hydrateLetters_(true);
  cachePutJson_("fitk_letters_pub_v1", letters, 600);
  return letters;
}

function bulkImportUsersInternal_(rowsIn, actorEmail, actorRole) {
  const prodiList = sheetAll_(SHEETS.MASTER_PRODI);
  const prodiLookup = {};
  prodiList.forEach((pr) => {
    prodiLookup[String(pr.id)] = pr.id;
    if (pr.singkatan) prodiLookup[String(pr.singkatan).trim().toUpperCase()] = pr.id;
    prodiLookup[String(pr.nama_prodi || "").trim().toUpperCase()] = pr.id;
    prodiLookup[String(pr.nama_lengkap_upper || "").trim().toUpperCase()] = pr.id;
    prodiLookup[`${pr.jenjang || ""} - ${pr.nama_prodi || ""}`.trim().toUpperCase()] = pr.id;
  });

  const existingUsers = sheetAll_(SHEETS.USERS);
  const seenEmails = new Set(existingUsers.map((x) => String(x.email || "").trim().toLowerCase()));
  const seenNims = new Set(existingUsers.map((x) => String(x.nim_nip || "").trim().toLowerCase()).filter(Boolean));

  const batch = [];
  const skipped = [];
  const rowStatuses = [];
  const tsNow = nowStr_();

  (rowsIn || []).forEach((rawR, idx) => {
    const nm = String(rawR.nama_lengkap || rawR["Nama Lengkap"] || "").trim().toUpperCase();
    const nimV = String(rawR.nim_nip || rawR["NIM / NIP"] || rawR["NIM/NIP"] || "").trim();
    const em = String(rawR.email || rawR.Email || "").trim().toLowerCase();
    const pw = String(rawR.password || rawR.Password || "fitk2026").trim() || "fitk2026";
    let rc = String(rawR.role_code || rawR.Role || "USER").trim().toUpperCase();
    if (!["SUPERADMIN", "VERIFIER_AKADEMIK", "VERIFIER_PRODI", "DOSEN", "USER"].includes(rc)) rc = "USER";
    const pRaw = String(rawR.prodi_id || rawR.prodi_kode || rawR.prodi || rawR.Prodi || "").trim();
    const pid = prodiLookup[pRaw.toUpperCase()] || prodiLookup[pRaw] || "";
    const stRaw = String(rawR.status || rawR.Status || "ACTIVE").trim().toUpperCase();
    const st = ["ACTIVE", "PENDING", "INACTIVE"].includes(stRaw) ? stRaw : "ACTIVE";
    const hp = String(rawR.no_hp || rawR["No HP"] || "").trim();

    if (!nm || !em) {
      skipped.push(`Baris ${idx + 1}: Nama atau Email kosong`);
      rowStatuses.push("LEWAT - DATA KOSONG");
      return;
    }
    if (seenEmails.has(em) || (nimV && seenNims.has(nimV.toLowerCase()))) {
      skipped.push(`Baris ${idx + 1} (${em}): NIM/NIP atau Email duplikat`);
      rowStatuses.push("LEWAT - DUPLIKAT");
      return;
    }
    seenEmails.add(em);
    if (nimV) seenNims.add(nimV.toLowerCase());
    const { salt, hash } = hashPassword_(pw);
    batch.push({
      nim_nip: nimV,
      nama_lengkap: nm,
      email: em,
      password_salt: salt,
      password_hash: hash,
      no_hp: hp,
      prodi_id: pid,
      role_code: rc,
      status: st,
      created_at: tsNow,
    });
    rowStatuses.push(`OK - ${st}`);
  });

  if (batch.length > 0) {
    sheetAppendBatch_(SHEETS.USERS, batch);
    invalidatePublicCaches_();
  }
  logAudit_(actorEmail, actorRole, "BULK_IMPORT_USERS", `inserted=${batch.length}`, `skipped=${skipped.length}`);
  return {
    inserted: batch.length,
    skipped: skipped.length,
    skipped_samples: skipped.slice(0, 10),
    rowStatuses,
    message: `Berhasil mengimpor ${batch.length} pengguna (${skipped.length} dilewati/duplikat).`,
  };
}

function handleApiRequest_(method, path, query, body, token) {
  // Fast-path cached routes BEFORE touching PropertiesService or Spreadsheets
  if (path === "/api/masters/wilayah" && method === "GET") {
    const lvl = String(query.level || "prov").toLowerCase();
    const prov = query.prov || "";
    const kab = query.kab || "";
    const kec = query.kec || "";
    const wKey = `wil_${sha256Hex_(`${lvl}|${prov}|${kab}|${kec}`).slice(0, 24)}`;
    const cachedW = cacheGetJson_(wKey);
    if (cachedW) return { status: 200, data: lvl === "subtree" ? { kabMap: cachedW } : { items: cachedW } };
    const tree = getWilayahTree_();
    if (lvl === "subtree" && prov && tree[prov]) {
      cachePutJson_(wKey, tree[prov], 21600);
      return { status: 200, data: { kabMap: tree[prov] } };
    }
    let items = [];
    if (lvl === "prov") items = Object.keys(tree).sort();
    else if (lvl === "kab" && tree[prov]) items = Object.keys(tree[prov]).sort();
    else if (lvl === "kec" && tree[prov] && tree[prov][kab]) items = Object.keys(tree[prov][kab]).sort();
    else if (tree[prov] && tree[prov][kab] && tree[prov][kab][kec]) items = tree[prov][kab][kec].slice().sort();
    cachePutJson_(wKey, items, 21600);
    return { status: 200, data: { items } };
  }

  let _portalUrlMemo = null;
  const getPortalUrlLazy_ = () => {
    if (_portalUrlMemo === null) _portalUrlMemo = getPortalBaseUrl_();
    return _portalUrlMemo;
  };

  // --- AUTH ---
  if (path === "/api/auth/login" && method === "POST") return handleLogin_(body, query);
  if (path === "/api/auth/register" && method === "POST") return handleRegister_(body, query);
  if (path === "/api/auth/forgot-password" && method === "POST") return handleForgotPassword_(body, getPortalUrlLazy_());
  if (path === "/api/auth/reset-password" && method === "POST") return handleResetPassword_(body);

  if (path === "/api/auth/me" && method === "GET") {
    const u = getAuthUserFromToken_(token);
    if (!u) return { status: 401, data: { error: "Belum login atau sesi berakhir." } };
    return { status: 200, data: { user: u } };
  }

  // --- PUBLIC BOOTSTRAP, MASTERS & CATALOG ---
  if (path === "/api/bootstrap" && method === "GET") {
    const pub = buildMastersPublicGas_();
    return {
      status: 200,
      data: {
        ...pub,
        letters: getActiveLettersCachedGas_(),
        settings: getPublicSiteSettingsGas_(query.dev || ""),
      },
    };
  }

  if (path === "/api/masters/public" && method === "GET") {
    return { status: 200, data: buildMastersPublicGas_() };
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
    return { status: 200, data: { letters: getActiveLettersCachedGas_() } };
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
    const viewUrl = `${getPortalUrlLazy_()}/?page=surat&no=${encodeURIComponent(sub.nomor_ajuan)}&sig=${sub.qr_sig}`;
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
    invalidateSessionCache_(token);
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

  if (path === "/api/submissions/preview" && method === "POST") {
    if (["SUPERADMIN", "DOSEN"].includes(u.role_code)) {
      return { status: 403, data: { error: "Akun Admin dan Dosen tidak diperkenankan mengisi pengajuan surat." } };
    }
    const activeCached = getActiveLettersCachedGas_();
    let letter = activeCached.find((l) => Number(l.id) === Number(body.letter_id));
    let fields = letter ? letter.fields || [] : [];
    let tableCols = [];
    if (letter) {
      fields.forEach((f) => {
        if (f.category === "COLUMN_GROUP" && Array.isArray(f.columns)) {
          tableCols = tableCols.concat(f.columns);
        }
      });
    } else {
      letter = sheetAll_(SHEETS.LETTER_TYPES).find(
        (l) => Number(l.id) === Number(body.letter_id) && l.status === "Aktif"
      );
      if (!letter) return { status: 404, data: { error: "Jenis surat tidak ditemukan atau nonaktif." } };
      fields = sheetAll_(SHEETS.FORM_FIELDS).filter((f) => Number(f.letter_id) === Number(letter.id));
      tableCols = sheetAll_(SHEETS.FORM_TABLE_COLUMNS).filter((c) => Number(c.letter_id) === Number(letter.id));
    }
    const prevRes = buildLetterPreviewGas_(letter, fields, tableCols, u, body);
    if (prevRes.error) return { status: 400, data: { error: prevRes.error } };
    return { status: 200, data: { ok: true, preview: prevRes.preview } };
  }

  if (path === "/api/submissions" && method === "POST") {
    if (["SUPERADMIN", "DOSEN"].includes(u.role_code)) {
      return { status: 403, data: { error: "Akun Admin dan Dosen tidak diperkenankan mengisi pengajuan surat." } };
    }
    if (String(getSetting_("maintenance_mode", "0")) === "1" && !isDevKeyValidGas_(query.dev || body.dev_key)) {
      return {
        status: 503,
        data: { error: "Website sedang dalam pemeliharaan (Maintenance). Pengajuan surat sementara ditutup." },
      };
    }
    const activeCached = getActiveLettersCachedGas_();
    let letter = activeCached.find((l) => Number(l.id) === Number(body.letter_id));
    let fields = letter ? letter.fields || [] : [];
    let tableCols = [];
    if (letter) {
      fields.forEach((f) => {
        if (f.category === "COLUMN_GROUP" && Array.isArray(f.columns)) {
          tableCols = tableCols.concat(f.columns);
        }
      });
    } else {
      letter = sheetAll_(SHEETS.LETTER_TYPES).find(
        (l) => Number(l.id) === Number(body.letter_id) && l.status === "Aktif"
      );
      if (!letter) return { status: 404, data: { error: "Jenis surat tidak ditemukan atau nonaktif." } };
      fields = sheetAll_(SHEETS.FORM_FIELDS).filter((f) => Number(f.letter_id) === Number(letter.id));
      tableCols = sheetAll_(SHEETS.FORM_TABLE_COLUMNS).filter((c) => Number(c.letter_id) === Number(letter.id));
    }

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

    // Save uploaded files directly into _STAGING on Google Drive (single folder RPC!)
    const savedFiles = [];
    if (valRes.stagedFiles.length > 0) {
      const staging = getStagingFolderFast_();
      const tsTag = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd_HHmmss");
      valRes.stagedFiles.forEach((fitem) => {
        const sName = `${safeFsName_(fitem.prefix, 16)}_${safeFsName_(nimPemohon, 14)}_${tsTag}.${fitem.ext || "bin"}`;
        const saved = saveBase64UploadToDrive_(staging, `${nomorAjuan}_${sName}`, fitem.base64);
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
          rel_path: `_STAGING/${nomorAjuan}_${sName}`,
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
      const pub = finalizeAndPublishLetter_(newSub.id, letter, getPortalUrlLazy_(), "SYSTEM_AUTO_APPROVE", newSub);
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
    if (!["SUPERADMIN", "VERIFIER_AKADEMIK", "VERIFIER_PRODI", "DOSEN"].includes(u.role_code)) {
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
    } else if (u.role_code === "DOSEN" && u.prodi_id) {
      rows = rows.filter(
        (s) => Number(s.assigned_prodi_id) === Number(u.prodi_id) || Number(s.prodi_id) === Number(u.prodi_id)
      );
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

  if (path === "/api/verifier/users" && method === "GET") {
    if (!["SUPERADMIN", "VERIFIER_AKADEMIK"].includes(u.role_code)) {
      return { status: 403, data: { error: "Khusus Superadmin atau Verifikator Akademik." } };
    }
    const allU = sheetAll_(SHEETS.USERS).filter((x) => x.role_code === "USER");
    const sorted = allU.slice().sort((a, b) => {
      const pa = a.status === "PENDING" ? 0 : 1;
      const pb = b.status === "PENDING" ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return Number(b.id) - Number(a.id);
    });
    const pendingCnt = allU.filter((x) => x.status === "PENDING").length;
    return { status: 200, data: { users: enrichUsersBatch_(sorted.slice(0, 250)), pending_count: pendingCnt } };
  }

  if (path === "/api/verifier/users/decide" && method === "POST") {
    if (!["SUPERADMIN", "VERIFIER_AKADEMIK"].includes(u.role_code)) {
      return { status: 403, data: { error: "Hanya Superadmin atau Verifikator Tim Akademik yang dapat memverifikasi akun pendaftar." } };
    }
    const targetId = Number(body.user_id);
    const decision = String(body.decision || "APPROVE").toUpperCase();
    const targetU = sheetAll_(SHEETS.USERS).find((x) => Number(x.id) === targetId);
    if (!targetU) return { status: 404, data: { error: "Pengguna tidak ditemukan." } };
    const newStatus = decision === "APPROVE" ? "ACTIVE" : "INACTIVE";
    sheetUpdateBy_(SHEETS.USERS, "id", targetId, { status: newStatus });
    invalidatePublicCaches_();
    if (newStatus === "ACTIVE") {
      sendEmailAndLog_(
        targetU.email,
        "[Persuratan FITK] Akun Anda Telah Diverifikasi & Aktif",
        `Yth. ${targetU.nama_lengkap},\n\nAkun mahasiswa Anda telah diverifikasi oleh ${u.nama_lengkap}.\nSilakan login melalui:\n${getPortalUrlLazy_()}/?page=login\n\nEmail: ${targetU.email}\nNIM/NIP: ${targetU.nim_nip}\n`,
        "Verifikasi_Akun",
        ""
      );
    } else {
      sendEmailAndLog_(
        targetU.email,
        "[Persuratan FITK] Pendaftaran Akun Ditolak / Dinonaktifkan",
        `Yth. ${targetU.nama_lengkap},\n\nPendaftaran akun Anda belum disetujui. Alasan: ${body.catatan || "-"}.\n`,
        "Verifikasi_Akun",
        ""
      );
    }
    logAudit_(u.email, u.role_code, `USER_VERIFY_${decision}`, targetU.email, newStatus);
    return { status: 200, data: { message: `Akun ${targetU.nama_lengkap} diubah ke status ${newStatus}.` } };
  }

  if (path === "/api/verifier/decide" && method === "POST") {
    if (!["SUPERADMIN", "VERIFIER_AKADEMIK", "VERIFIER_PRODI", "DOSEN"].includes(u.role_code)) {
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
    if (
      u.role_code === "DOSEN" &&
      u.prodi_id &&
      Number(sub.assigned_prodi_id) !== Number(u.prodi_id) &&
      Number(sub.prodi_id) !== Number(u.prodi_id)
    ) {
      return { status: 403, data: { error: "Pengajuan ini bukan milik Program Studi binaan Anda." } };
    }
    if ((decision === "Revisi" || decision === "Ditolak") && !catatan) {
      return { status: 400, data: { error: `Catatan wajib diisi jika status ${decision}.` } };
    }
    const letter = sheetAll_(SHEETS.LETTER_TYPES).find((l) => Number(l.id) === Number(sub.letter_id));
    if (decision === "Diterima") {
      sheetUpdateBy_(SHEETS.SUBMISSIONS, "id", sub.id, { catatan });
      const res = finalizeAndPublishLetter_(sub.id, letter, getPortalUrlLazy_(), u.email, { ...sub, catatan });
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
      const indukList = sheetAll_(SHEETS.NOMOR_INDUK_SURAT).slice().sort((a, b) => Number(b.id) - Number(a.id));
      const rawLast = getSetting_("nomor_induk_last", "");
      const lastInduk = rawLast !== "" ? Number(rawLast) : indukList.length ? Math.max(...indukList.map((n) => Number(n.nomor_urut || 0))) : 227;
      const subs = sheetAll_(SHEETS.SUBMISSIONS);
      const subByAjuan = {};
      subs.forEach((s) => {
        subByAjuan[s.nomor_ajuan] = s;
      });
      const portalUrl = getPortalUrlLazy_();
      const enrichedInduk = indukList.slice(0, 30).map((n) => {
        const sMatch = subByAjuan[n.nomor_ajuan] || {};
        const pdfDirect =
          sMatch.pdf_drive_url ||
          (String(n.pdf_rel_path || "").startsWith("http") ? n.pdf_rel_path : "");
        return {
          ...n,
          pdf_url: pdfDirect,
          view_url: n.view_url || (sMatch.qr_sig ? `${portalUrl}/?page=surat&no=${encodeURIComponent(n.nomor_ajuan)}&sig=${sMatch.qr_sig}` : ""),
        };
      });
      const lastResmi = indukList.length && indukList[0].nomor_surat_resmi ? indukList[0].nomor_surat_resmi : `B-${lastInduk}/F1/KM.01.3/IX/2026`;
      const dtNow = formatIndoDate_();
      const fmtDef = getSetting_("nomor_surat_pattern_default", "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}") || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}";
      const digitsCfg = Number(getSetting_("nomor_surat_digits", "0") || 0);
      const nextPreview = fmtDef
        .split("{{NOMOR}}").join(formatNomorUrut_(lastInduk + 1, digitsCfg))
        .split("{{BULAN_ROMAWI}}").join(dtNow.bulanRomawi)
        .split("{{BULAN_ANGKA}}").join(dtNow.bulan2Digit)
        .split("{{TAHUN}}").join(dtNow.tahun);
      const allUsers = sheetAll_(SHEETS.USERS);
      return {
        status: 200,
        data: {
          total_letters: sheetAll_(SHEETS.LETTER_TYPES).length,
          total_users: allUsers.length,
          pending_users_count: allUsers.filter((x) => x.status === "PENDING").length,
          total_submissions: subs.length,
          pending_count: subs.filter((s) => s.status_surat === "Menunggu Verifikasi").length,
          last_nomor_induk: lastInduk,
          last_nomor_surat_resmi: lastResmi,
          next_nomor_surat_preview: nextPreview,
          portal_base_url: portalUrl,
          nomor_induk_list: enrichedInduk,
        },
      };
    }

    if (path === "/api/admin/export-surat" && method === "GET") {
      const startDate = String(query.start_date || "").trim();
      const endDate = String(query.end_date || "").trim();
      const filterCode = String(query.letter_code || "").trim().toUpperCase();
      const includeUnissued = String(query.include_unissued || "0") === "1";

      const indukList = sheetAll_(SHEETS.NOMOR_INDUK_SURAT).slice().sort((a, b) => Number(a.nomor_urut || 0) - Number(b.nomor_urut || 0));
      const subs = sheetAll_(SHEETS.SUBMISSIONS);
      const lts = sheetAll_(SHEETS.LETTER_TYPES);
      const subByAjuan = {};
      subs.forEach((s) => {
        subByAjuan[s.nomor_ajuan] = s;
      });
      const ltById = {};
      const ltByCode = {};
      lts.forEach((l) => {
        ltById[Number(l.id)] = l;
        ltByCode[String(l.kode || "").toUpperCase()] = l;
      });

      const seenAjuan = {};
      const exportRows = [];
      indukList.forEach((n) => {
        seenAjuan[n.nomor_ajuan] = true;
        const sMatch = subByAjuan[n.nomor_ajuan] || {};
        const dtStr = String(n.issued_at || sMatch.updated_at || sMatch.created_at || "").trim();
        const dateOnly = /^\d{4}-\d{2}-\d{2}/.test(dtStr) ? dtStr.slice(0, 10) : "";
        const lCode = String(n.letter_code || sMatch.letter_code || "").trim();
        if (filterCode && filterCode !== "ALL" && lCode.toUpperCase() !== filterCode) return;
        if (startDate && (!dateOnly || dateOnly < startDate)) return;
        if (endDate && (!dateOnly || dateOnly > endDate)) return;

        const ltMeta = ltByCode[lCode.toUpperCase()] || ltById[Number(sMatch.letter_id)] || {};
        const pdfLink =
          sMatch.pdf_drive_url ||
          (String(n.pdf_rel_path || "").startsWith("http") ? n.pdf_rel_path : "") ||
          "";
        exportRows.push({
          nomor_urut: n.nomor_urut !== undefined && n.nomor_urut !== "" ? n.nomor_urut : "-",
          nomor_surat_resmi: n.nomor_surat_resmi || "-",
          nomor_ajuan: n.nomor_ajuan || "-",
          letter_code: lCode || "-",
          jenis_surat: n.jenis_surat || ltMeta.nama_surat || "-",
          judul_surat: n.judul_surat || `${n.jenis_surat || lCode} - ${n.nama_pemohon || ""}`.trim(),
          status: n.status || sMatch.status_surat || "Surat Terbit",
          pdf_url: pdfLink || "-",
          issued_at: dtStr,
          date_only: dateOnly,
        });
      });

      if (includeUnissued) {
        subs.forEach((s) => {
          if (seenAjuan[s.nomor_ajuan]) return;
          const dtStr = String(s.updated_at || s.created_at || "").trim();
          const dateOnly = /^\d{4}-\d{2}-\d{2}/.test(dtStr) ? dtStr.slice(0, 10) : "";
          const lCode = String(s.letter_code || "").trim();
          if (filterCode && filterCode !== "ALL" && lCode.toUpperCase() !== filterCode) return;
          if (startDate && (!dateOnly || dateOnly < startDate)) return;
          if (endDate && (!dateOnly || dateOnly > endDate)) return;
          const ltMeta = ltById[Number(s.letter_id)] || ltByCode[lCode.toUpperCase()] || {};
          const jSurat = ltMeta.nama_surat || lCode || "-";
          exportRows.push({
            nomor_urut: "-",
            nomor_surat_resmi: s.nomor_surat_resmi || "-",
            nomor_ajuan: s.nomor_ajuan || "-",
            letter_code: lCode || "-",
            jenis_surat: jSurat,
            judul_surat: `${jSurat} - ${s.nama_pemohon || ""}`.trim(),
            status: s.status_surat || "-",
            pdf_url: s.pdf_drive_url || "-",
            issued_at: dtStr,
            date_only: dateOnly,
          });
        });
      }

      return { status: 200, data: { rows: exportRows, total: exportRows.length } };
    }

    if (path === "/api/admin/settings" && method === "GET") {
      const indukList = sheetAll_(SHEETS.NOMOR_INDUK_SURAT).slice().sort((a, b) => Number(b.id) - Number(a.id));
      const rawLast = getSetting_("nomor_induk_last", "");
      const lastInduk = rawLast !== "" ? Number(rawLast) : indukList.length ? Math.max(...indukList.map((n) => Number(n.nomor_urut || 0))) : 227;
      const lastResmi = indukList.length && indukList[0].nomor_surat_resmi ? indukList[0].nomor_surat_resmi : `B-${lastInduk}/F1/KM.01.3/IX/2026`;
      const dtNow = formatIndoDate_();
      const fmtDef = getSetting_("nomor_surat_pattern_default", "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}") || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}";
      const digitsCfg = Number(getSetting_("nomor_surat_digits", "0") || 0);
      const nextPreview = fmtDef
        .split("{{NOMOR}}").join(formatNomorUrut_(lastInduk + 1, digitsCfg))
        .split("{{BULAN_ROMAWI}}").join(dtNow.bulanRomawi)
        .split("{{BULAN_ANGKA}}").join(dtNow.bulan2Digit)
        .split("{{TAHUN}}").join(dtNow.tahun);
      return {
        status: 200,
        data: {
          settings: {
            portal_base_url: getPortalUrlLazy_(),
            nomor_induk_last: lastInduk,
            nomor_surat_digits: digitsCfg,
            last_nomor_surat_resmi: lastResmi,
            nomor_surat_pattern_default: fmtDef,
            next_nomor_surat_preview: nextPreview,
            ...getPublicSiteSettingsGas_(query.dev || ""),
            maintenance_dev_key: String(getSetting_("maintenance_dev_key", "fitk-dev-2026") || "fitk-dev-2026"),
          },
        },
      };
    }

    if (path === "/api/admin/settings" && method === "PUT") {
      if (body.portal_base_url !== undefined) {
        const purl = String(body.portal_base_url || "https://surat-mahasiswa-fitk.pages.dev").trim().replace(/\/$/, "");
        setSetting_("portal_base_url", purl);
      }
      if (body.nomor_induk_last !== undefined && body.nomor_induk_last !== "") {
        const nLast = Math.max(0, Number(body.nomor_induk_last || 0));
        setSetting_("nomor_induk_last", String(nLast));
      }
      if (body.nomor_surat_pattern_default) {
        setSetting_("nomor_surat_pattern_default", String(body.nomor_surat_pattern_default).trim());
      }
      if (body.nomor_surat_digits !== undefined && body.nomor_surat_digits !== "") {
        const dCfg = Math.max(0, Math.min(8, Number(body.nomor_surat_digits || 0)));
        setSetting_("nomor_surat_digits", String(dCfg));
      }
      if (body.banner_enabled !== undefined) {
        const be = body.banner_enabled === false || String(body.banner_enabled) === "0" ? "0" : "1";
        setSetting_("banner_enabled", be);
      }
      if (body.banner_image_url !== undefined) {
        setSetting_("banner_image_url", String(body.banner_image_url || "").trim());
      }
      if (body.banner_title !== undefined) {
        setSetting_("banner_title", String(body.banner_title || "Layanan Surat Mahasiswa FITK").trim());
      }
      if (body.banner_subtitle !== undefined) {
        setSetting_("banner_subtitle", String(body.banner_subtitle || "UIN Syarif Hidayatullah Jakarta").trim());
      }
      if (body.maintenance_mode !== undefined) {
        const mm = body.maintenance_mode === true || String(body.maintenance_mode) === "1" ? "1" : "0";
        setSetting_("maintenance_mode", mm);
      }
      if (body.maintenance_message !== undefined) {
        setSetting_(
          "maintenance_message",
          String(
            body.maintenance_message ||
              "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi."
          ).trim()
        );
      }
      if (body.maintenance_dev_key !== undefined) {
        const dKey = String(body.maintenance_dev_key || "").trim() || "fitk-dev-2026";
        setSetting_("maintenance_dev_key", dKey);
      }
      if (body.footer_copyright !== undefined) {
        setSetting_(
          "footer_copyright",
          String(
            body.footer_copyright || "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist"
          ).trim()
        );
      }
      invalidatePublicCaches_();
      logAudit_(u.email, u.role_code, "UPDATE_SETTINGS", "APP_SETTINGS", JSON.stringify(body));
      const newLast = Number(getSetting_("nomor_induk_last", "227") || 227);
      const digitsCfg = Number(getSetting_("nomor_surat_digits", "0") || 0);
      const indukList = sheetAll_(SHEETS.NOMOR_INDUK_SURAT).slice().sort((a, b) => Number(b.id) - Number(a.id));
      const lastResmi = indukList.length && indukList[0].nomor_surat_resmi ? indukList[0].nomor_surat_resmi : `B-${newLast}/F1/KM.01.3/IX/2026`;
      const dtNow = formatIndoDate_();
      const fmtDef = getSetting_("nomor_surat_pattern_default", "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}") || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}";
      const nextPreview = fmtDef
        .split("{{NOMOR}}").join(formatNomorUrut_(newLast + 1, digitsCfg))
        .split("{{BULAN_ROMAWI}}").join(dtNow.bulanRomawi)
        .split("{{BULAN_ANGKA}}").join(dtNow.bulan2Digit)
        .split("{{TAHUN}}").join(dtNow.tahun);
      return {
        status: 200,
        data: {
          message: "Pengaturan sistem berhasil disimpan.",
          settings: {
            portal_base_url: getPortalBaseUrl_(),
            nomor_induk_last: newLast,
            nomor_surat_digits: digitsCfg,
            last_nomor_surat_resmi: lastResmi,
            nomor_surat_pattern_default: fmtDef,
            next_nomor_surat_preview: nextPreview,
            ...getPublicSiteSettingsGas_(query.dev || ""),
            maintenance_dev_key: String(getSetting_("maintenance_dev_key", "fitk-dev-2026") || "fitk-dev-2026"),
          },
        },
      };
    }

    if (path === "/api/admin/upload-banner" && method === "POST") {
      const b64 = String(body.base64 || "");
      if (!b64) return { status: 400, data: { error: "File gambar banner wajib dipilih." } };
      const { system } = getDriveFolders_();
      const rawName = String(body.name || "banner_fitk.jpg");
      const ext = rawName.includes(".") ? rawName.split(".").pop().toLowerCase() : "jpg";
      const mime =
        ext === "png"
          ? "image/png"
          : ext === "webp"
          ? "image/webp"
          : ext === "gif"
          ? "image/gif"
          : "image/jpeg";
      const rawB64 = b64.includes(",") ? b64.split(",").pop() : b64;
      const bytes = Utilities.base64Decode(rawB64);
      const fname = `banner_fitk_${Date.now()}.${ext}`;
      const f = system.createFile(Utilities.newBlob(bytes, mime, fname));
      try {
        f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (_) {}
      const bannerUrl = `https://lh3.googleusercontent.com/d/${f.getId()}=w1400`;
      setSetting_("banner_image_url", bannerUrl);
      invalidatePublicCaches_();
      logAudit_(u.email, u.role_code, "UPLOAD_BANNER", fname, bannerUrl);
      return { status: 200, data: { ok: true, url: bannerUrl, file_id: f.getId(), message: "Gambar banner berhasil diunggah & diaktifkan!" } };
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
      ensureDosenRoleExists_();
      const qTxt = String(query.q || "").trim().toLowerCase();
      const fProdi = String(query.prodi_id || "").trim();
      const fRole = String(query.role_code || "").trim();
      const fStatus = String(query.status || "").trim();
      const page = Math.max(1, Number(query.page || 1));
      const psizeRaw = String(query.page_size || "50");
      const pageSize = psizeRaw === "0" || psizeRaw === "all" ? 5000 : Math.max(10, Math.min(200, Number(psizeRaw || 50)));

      const allRaw = sheetAll_(SHEETS.USERS);
      const prodiCounts = {};
      const roleCounts = {};
      let pendingCnt = 0;
      allRaw.forEach((usr) => {
        if (usr.status === "PENDING") pendingCnt += 1;
        if (usr.prodi_id) {
          const k = String(usr.prodi_id);
          prodiCounts[k] = (prodiCounts[k] || 0) + 1;
        }
        roleCounts[usr.role_code] = (roleCounts[usr.role_code] || 0) + 1;
      });

      const filtered = allRaw
        .filter((usr) => {
          if (fProdi && String(usr.prodi_id) !== fProdi) return false;
          if (fRole && String(usr.role_code) !== fRole) return false;
          if (fStatus && String(usr.status) !== fStatus) return false;
          if (qTxt) {
            const hay = `${usr.nama_lengkap} ${usr.email} ${usr.nim_nip}`.toLowerCase();
            if (!hay.includes(qTxt)) return false;
          }
          return true;
        })
        .sort((a, b) => {
          const pa = a.status === "PENDING" ? 0 : 1;
          const pb = b.status === "PENDING" ? 0 : 1;
          if (pa !== pb) return pa - pb;
          return Number(b.id) - Number(a.id);
        });

      const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
      const users = enrichUsersBatch_(slice);
      const roles = sheetAll_(SHEETS.ROLES);
      return {
        status: 200,
        data: {
          users,
          total: filtered.length,
          total_all: allRaw.length,
          pending_count: pendingCnt,
          prodi_counts: prodiCounts,
          role_counts: roleCounts,
          page,
          page_size: pageSize,
          roles,
        },
      };
    }

    if (path === "/api/admin/users" && method === "POST") {
      const email = String(body.email || "").trim().toLowerCase();
      const nama = String(body.nama_lengkap || "").trim().toUpperCase();
      const nim = String(body.nim_nip || "").trim();
      if (!nama || !email) return { status: 400, data: { error: "Nama dan email wajib diisi." } };
      const allUsers = sheetAll_(SHEETS.USERS);
      if (
        allUsers.some(
          (x) =>
            String(x.email).toLowerCase() === email ||
            (nim && String(x.nim_nip || "").trim().toLowerCase() === nim.toLowerCase())
        )
      ) {
        return { status: 400, data: { error: "Email atau NIM/NIP sudah digunakan akun lain." } };
      }
      const { salt, hash } = hashPassword_(String(body.password || "fitk2026"));
      sheetAppend_(SHEETS.USERS, {
        nim_nip: nim,
        nama_lengkap: nama,
        email,
        password_salt: salt,
        password_hash: hash,
        no_hp: String(body.no_hp || ""),
        prodi_id: body.prodi_id || "",
        role_code: String(body.role_code || "USER").toUpperCase(),
        status: String(body.status || "ACTIVE").toUpperCase(),
        created_at: nowStr_(),
      });
      invalidatePublicCaches_();
      logAudit_(u.email, u.role_code, "CREATE_USER", email, body.role_code || "USER");
      return { status: 201, data: { message: "Pengguna berhasil dibuat." } };
    }

    if (path === "/api/admin/users/bulk-import" && method === "POST") {
      const rowsIn = body.rows || [];
      if (!Array.isArray(rowsIn) || rowsIn.length === 0) {
        return { status: 400, data: { error: "Tidak ada baris data pengguna untuk diimpor." } };
      }
      const lock = LockService.getScriptLock();
      lock.waitLock(25000);
      try {
        const res = bulkImportUsersInternal_(rowsIn, u.email, u.role_code);
        return { status: 201, data: res };
      } finally {
        lock.releaseLock();
      }
    }

    if (path === "/api/admin/users/bulk-action" && method === "POST") {
      const act = String(body.action || "").toUpperCase();
      const ids = (body.user_ids || []).map((x) => Number(x)).filter((n) => n > 0 && n !== Number(u.id));
      if (!ids.length) return { status: 400, data: { error: "Pilih minimal satu akun selain akun Anda sendiri." } };
      if (act === "VERIFY") {
        ids.forEach((uidI) => sheetUpdateBy_(SHEETS.USERS, "id", uidI, { status: "ACTIVE" }));
        invalidatePublicCaches_();
        return { status: 200, data: { message: `${ids.length} akun telah diverifikasi (ACTIVE).` } };
      }
      if (act === "RESET_PASSWORD") {
        const newPwd = String(body.new_password || "fitk2026").trim() || "fitk2026";
        ids.forEach((uidI) => {
          const { salt, hash } = hashPassword_(newPwd);
          sheetUpdateBy_(SHEETS.USERS, "id", uidI, { password_salt: salt, password_hash: hash });
        });
        return { status: 200, data: { message: `Password untuk ${ids.length} akun direset.` } };
      }
      if (act === "DELETE") {
        ids.forEach((uidI) => {
          sheetDeleteBy_(SHEETS.SESSIONS, "user_id", uidI);
          sheetDeleteBy_(SHEETS.USERS, "id", uidI);
        });
        invalidatePublicCaches_();
        logAudit_(u.email, u.role_code, "BULK_DELETE_USERS", ids.join(","), `count=${ids.length}`);
        return { status: 200, data: { message: `${ids.length} akun berhasil dihapus.` } };
      }
      return { status: 400, data: { error: `Aksi bulk '${act}' tidak dikenal.` } };
    }

    const mUid = path.match(/^\/api\/admin\/users\/(\d+)$/);
    if (mUid && method === "PUT") {
      const uid = Number(mUid[1]);
      const namaUp = String(body.nama_lengkap || "").trim().toUpperCase();
      const nimUp = String(body.nim_nip || "").trim();
      const emailUp = String(body.email || "").trim().toLowerCase();
      const dup = sheetAll_(SHEETS.USERS).find(
        (x) =>
          Number(x.id) !== uid &&
          ((emailUp && String(x.email).toLowerCase() === emailUp) ||
            (nimUp && String(x.nim_nip || "").trim().toLowerCase() === nimUp.toLowerCase()))
      );
      if (dup) return { status: 400, data: { error: "Email atau NIM/NIP sudah digunakan akun lain." } };
      const patch = {
        nama_lengkap: namaUp,
        nim_nip: nimUp,
        role_code: body.role_code || "USER",
        prodi_id: body.prodi_id || "",
        status: body.status || "ACTIVE",
      };
      if (emailUp) patch.email = emailUp;
      sheetUpdateBy_(SHEETS.USERS, "id", uid, patch);
      invalidatePublicCaches_();
      logAudit_(u.email, u.role_code, "UPDATE_USER", String(uid), `Role=${body.role_code}`);
      return { status: 200, data: { message: "Data pengguna diperbarui." } };
    }

    if (mUid && method === "DELETE") {
      const uid = Number(mUid[1]);
      if (uid === Number(u.id)) {
        return { status: 400, data: { error: "Tidak dapat menghapus akun yang sedang login." } };
      }
      sheetDeleteBy_(SHEETS.SESSIONS, "user_id", uid);
      sheetDeleteBy_(SHEETS.USERS, "id", uid);
      invalidatePublicCaches_();
      logAudit_(u.email, u.role_code, "DELETE_USER", String(uid), "Deleted");
      return { status: 200, data: { message: "Pengguna berhasil dihapus." } };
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

    if (path === "/api/admin/sync-sheets" && method === "POST") {
      const syncRes = syncMasterSheetsAndAutoIds_();
      const pub = buildMastersPublicGas_();
      const lets = getActiveLettersCachedGas_();
      logAudit_(u.email, u.role_code, "HARD_REFRESH_SHEETS", "MASTERS", `auto_assigned=${syncRes.autoAssignedCount}`);
      return {
        status: 200,
        data: {
          ok: true,
          message: syncRes.autoAssignedCount
            ? `Refresh keras selesai! ${syncRes.autoAssignedCount} baris baru dari Google Sheet otomatis diberi ID & dimuat.`
            : "Refresh keras selesai! Data terbaru berhasil dimuat langsung dari Google Sheet.",
          auto_assigned: syncRes.autoAssignedCount,
          bootstrap: {
            ...pub,
            letters: lets,
            settings: getPublicSiteSettingsGas_(query.dev || ""),
          },
        },
      };
    }

    if (path === "/api/admin/custom-masters" && method === "POST") {
      let mc = String(body.master_code || "").trim().toUpperCase().replace(/\s+/g, "_");
      if (!mc.startsWith("MASTER_")) mc = "MASTER_" + mc;
      const mn = String(body.master_name || "").trim();
      if (!mn) return { status: 400, data: { error: "Nama master wajib diisi." } };
      if (sheetAll_(SHEETS.CUSTOM_MASTERS).some((m) => m.master_code === mc)) {
        return { status: 400, data: { error: `Kode ${mc} sudah ada.` } };
      }
      const createdCm = sheetAppend_(SHEETS.CUSTOM_MASTERS, {
        master_code: mc,
        master_name: mn,
        description: body.description || "",
        columns_json: JSON.stringify(body.columns || ["Nama"]),
        is_system: 0,
        created_at: nowStr_(),
      });
      invalidatePublicCaches_();
      return { status: 201, data: { ok: true, id: createdCm.id, message: `Custom Master '${mn}' (${mc}) berhasil dibuat.` } };
    }

    const mCmDel = path.match(/^\/api\/admin\/custom-masters\/(\d+)$/);
    if (mCmDel && method === "DELETE") {
      const mid = Number(mCmDel[1]);
      sheetDeleteBy_(SHEETS.CUSTOM_MASTER_ITEMS, "master_id", mid);
      sheetDeleteBy_(SHEETS.CUSTOM_MASTERS, "id", mid);
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Custom Master berhasil dihapus." } };
    }

    const mCmi = path.match(/^\/api\/admin\/custom-masters\/(\d+)\/items$/);
    if (mCmi && method === "POST") {
      const createdCmi = sheetAppend_(SHEETS.CUSTOM_MASTER_ITEMS, {
        master_id: Number(mCmi[1]),
        data_json: JSON.stringify(body.data || {}),
        is_active: 1,
        sort_order: 0,
      });
      invalidatePublicCaches_();
      return { status: 201, data: { ok: true, id: createdCmi.id, message: "Data master ditambahkan." } };
    }

    const mCmiItem = path.match(/^\/api\/admin\/custom-masters\/items\/(\d+)$/);
    if (mCmiItem && method === "PUT") {
      sheetUpdateBy_(SHEETS.CUSTOM_MASTER_ITEMS, "id", Number(mCmiItem[1]), {
        data_json: JSON.stringify(body.data || {}),
      });
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Item master diperbarui." } };
    }
    if (mCmiItem && method === "DELETE") {
      sheetDeleteBy_(SHEETS.CUSTOM_MASTER_ITEMS, "id", Number(mCmiItem[1]));
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Item master dihapus." } };
    }

    if (path === "/api/admin/master/prodi" && method === "POST") {
      const jen = String(body.jenjang || "S1").trim();
      const nm = String(body.nama_prodi || "").trim();
      const sk = String(body.singkatan || "").trim().toUpperCase();
      const upperNm = sk ? `${nm.toUpperCase()} (${sk})` : nm.toUpperCase();
      const createdPr = sheetAppend_(SHEETS.MASTER_PRODI, {
        jenjang: jen,
        nama_prodi: nm,
        singkatan: sk,
        nama_lengkap_upper: upperNm,
        kaprodi_id: body.kaprodi_id || "",
        verifier_user_id: body.verifier_user_id || "",
        status: "Aktif",
      });
      invalidatePublicCaches_();
      return { status: 201, data: { ok: true, id: createdPr.id, message: "Prodi ditambahkan." } };
    }

    const mProdiId = path.match(/^\/api\/admin\/master\/prodi\/(\d+)$/);
    if (mProdiId && method === "PUT") {
      const pid = Number(mProdiId[1]);
      const cur = sheetAll_(SHEETS.MASTER_PRODI).find((x) => Number(x.id) === pid);
      if (!cur) return { status: 404, data: { error: "Prodi tidak ditemukan." } };
      const jen = String(body.jenjang !== undefined ? body.jenjang : cur.jenjang || "S1").trim();
      const nm = String(body.nama_prodi !== undefined ? body.nama_prodi : cur.nama_prodi || "").trim();
      const sk = String(body.singkatan !== undefined ? body.singkatan : cur.singkatan || "").trim().toUpperCase();
      const upperNm = sk ? `${nm.toUpperCase()} (${sk})` : nm.toUpperCase();
      sheetUpdateBy_(SHEETS.MASTER_PRODI, "id", pid, {
        jenjang: jen,
        nama_prodi: nm,
        singkatan: sk,
        nama_lengkap_upper: upperNm,
        kaprodi_id: body.kaprodi_id !== undefined ? body.kaprodi_id : cur.kaprodi_id,
        verifier_user_id: body.verifier_user_id !== undefined ? body.verifier_user_id : cur.verifier_user_id,
        status: body.status || cur.status || "Aktif",
      });
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Prodi diperbarui." } };
    }
    if (mProdiId && method === "DELETE") {
      sheetDeleteBy_(SHEETS.MASTER_PRODI, "id", Number(mProdiId[1]));
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Prodi dihapus." } };
    }

    if (path === "/api/admin/master/kaprodi" && method === "POST") {
      const createdKp = sheetAppend_(SHEETS.MASTER_KAPRODI, {
        nama_kaprodi: body.nama_kaprodi || "",
        nip_nrp: body.nip_nrp || body.nip || "",
        tugas_tambahan: body.tugas_tambahan || "",
        email: body.email || body.email_kaprodi || "",
        status: "Aktif",
      });
      invalidatePublicCaches_();
      return { status: 201, data: { ok: true, id: createdKp.id, message: "Kaprodi ditambahkan." } };
    }

    const mKaprodiId = path.match(/^\/api\/admin\/master\/kaprodi\/(\d+)$/);
    if (mKaprodiId && method === "PUT") {
      const kid = Number(mKaprodiId[1]);
      const cur = sheetAll_(SHEETS.MASTER_KAPRODI).find((x) => Number(x.id) === kid);
      if (!cur) return { status: 404, data: { error: "Kaprodi tidak ditemukan." } };
      sheetUpdateBy_(SHEETS.MASTER_KAPRODI, "id", kid, {
        nama_kaprodi: body.nama_kaprodi !== undefined ? body.nama_kaprodi : cur.nama_kaprodi,
        nip_nrp: body.nip_nrp !== undefined ? body.nip_nrp : (body.nip !== undefined ? body.nip : cur.nip_nrp),
        tugas_tambahan: body.tugas_tambahan !== undefined ? body.tugas_tambahan : cur.tugas_tambahan,
        email: body.email !== undefined ? body.email : (body.email_kaprodi !== undefined ? body.email_kaprodi : cur.email),
        status: body.status || cur.status || "Aktif",
      });
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Kaprodi diperbarui." } };
    }
    if (mKaprodiId && method === "DELETE") {
      sheetDeleteBy_(SHEETS.MASTER_KAPRODI, "id", Number(mKaprodiId[1]));
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Kaprodi dihapus." } };
    }

    if (path === "/api/admin/master/dosen" && method === "POST") {
      const createdDs = sheetAppend_(SHEETS.MASTER_DOSEN, {
        nama_pegawai: body.nama_pegawai || "",
        status: body.status || "Aktif",
        kategori: body.kategori || "Dosen",
        jenis_kepegawaian: body.jenis_kepegawaian || "Dosen FITK",
      });
      invalidatePublicCaches_();
      return { status: 201, data: { ok: true, id: createdDs.id, message: "Dosen ditambahkan." } };
    }

    const mDosenId = path.match(/^\/api\/admin\/master\/dosen\/(\d+)$/);
    if (mDosenId && method === "PUT") {
      const did = Number(mDosenId[1]);
      const cur = sheetAll_(SHEETS.MASTER_DOSEN).find((x) => Number(x.id) === did);
      if (!cur) return { status: 404, data: { error: "Dosen tidak ditemukan." } };
      sheetUpdateBy_(SHEETS.MASTER_DOSEN, "id", did, {
        nama_pegawai: body.nama_pegawai !== undefined ? body.nama_pegawai : cur.nama_pegawai,
        status: body.status !== undefined ? body.status : cur.status,
        kategori: body.kategori !== undefined ? body.kategori : cur.kategori,
        jenis_kepegawaian: body.jenis_kepegawaian !== undefined ? body.jenis_kepegawaian : cur.jenis_kepegawaian,
      });
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Dosen diperbarui." } };
    }
    if (mDosenId && method === "DELETE") {
      sheetDeleteBy_(SHEETS.MASTER_DOSEN, "id", Number(mDosenId[1]));
      invalidatePublicCaches_();
      return { status: 200, data: { ok: true, message: "Dosen dihapus." } };
    }

    if (path === "/api/admin/master/pejabat" && method === "POST") {
      const kodeP = String(body.kode || "").trim().toUpperCase().replace(/\s+/g, "_");
      if (!kodeP || !body.nama_pejabat) {
        return { status: 400, data: { error: "Kode dan Nama Pejabat wajib diisi." } };
      }
      let ttdVal = String(body.ttd_asset || "").trim();
      if (body.ttd_base64) {
        const { system } = getDriveFolders_();
        const saved = saveBase64UploadToDrive_(system, `ttd_${safeFsName_(kodeP, 20).toLowerCase()}.png`, body.ttd_base64);
        ttdVal = saved.drive_url;
      }
      sheetAppend_(SHEETS.MASTER_PEJABAT, {
        kode: kodeP,
        a_n: body.a_n || "a.n. Dekan",
        jabatan: body.jabatan || "",
        nama_pejabat: body.nama_pejabat,
        nip: body.nip || "-",
        pangkat_gol: body.pangkat_gol || "",
        ttd_asset: ttdVal,
      });
      invalidatePublicCaches_();
      return { status: 201, data: { message: "Pejabat penandatangan ditambahkan." } };
    }

    const mPej = path.match(/^\/api\/admin\/master\/pejabat\/(\d+)$/);
    if (mPej && method === "PUT") {
      const pid = Number(mPej[1]);
      const curP = sheetAll_(SHEETS.MASTER_PEJABAT).find((x) => Number(x.id) === pid);
      if (!curP) return { status: 404, data: { error: "Pejabat tidak ditemukan." } };
      const kodeP = String(body.kode || curP.kode).trim().toUpperCase().replace(/\s+/g, "_");
      let ttdVal = String(body.ttd_asset !== undefined ? body.ttd_asset : curP.ttd_asset || "").trim();
      if (body.ttd_base64) {
        const { system } = getDriveFolders_();
        const saved = saveBase64UploadToDrive_(system, `ttd_${safeFsName_(kodeP, 20).toLowerCase()}.png`, body.ttd_base64);
        ttdVal = saved.drive_url;
      }
      sheetUpdateBy_(SHEETS.MASTER_PEJABAT, "id", pid, {
        kode: kodeP,
        a_n: body.a_n || curP.a_n,
        jabatan: body.jabatan !== undefined ? body.jabatan : curP.jabatan,
        nama_pejabat: body.nama_pejabat || curP.nama_pejabat,
        nip: body.nip !== undefined ? body.nip : curP.nip,
        pangkat_gol: body.pangkat_gol !== undefined ? body.pangkat_gol : curP.pangkat_gol,
        ttd_asset: ttdVal,
      });
      invalidatePublicCaches_();
      return { status: 200, data: { message: "Data pejabat diperbarui." } };
    }

    if (mPej && method === "DELETE") {
      sheetDeleteBy_(SHEETS.MASTER_PEJABAT, "id", Number(mPej[1]));
      invalidatePublicCaches_();
      return { status: 200, data: { message: "Data pejabat dihapus." } };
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
      invalidatePublicCaches_();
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
      invalidatePublicCaches_();
      try {
        const docIdClr = extractDriveId_(body.template_link);
        const cache = getScriptCacheSafe_();
        if (docIdClr && cache) cache.remove(`tpl_prev_v1_${docIdClr}`);
      } catch (_) {}
      logAudit_(u.email, u.role_code, "UPDATE_LETTER_TYPE", String(lid), body.nama_surat || "");
      return { status: 200, data: { message: "Konfigurasi surat & form berhasil disimpan!" } };
    }

    if (mLid && method === "DELETE") {
      const lid = Number(mLid[1]);
      sheetDeleteBy_(SHEETS.FORM_TABLE_COLUMNS, "letter_id", lid);
      sheetDeleteBy_(SHEETS.FORM_FIELDS, "letter_id", lid);
      sheetDeleteBy_(SHEETS.LETTER_TYPES, "id", lid);
      invalidatePublicCaches_();
      logAudit_(u.email, u.role_code, "DELETE_LETTER_TYPE", String(lid), "Deleted");
      return { status: 200, data: { message: "Format surat berhasil dihapus." } };
    }

    if (path === "/api/admin/backup" && method === "GET") {
      const exportSheets = [
        { key: "app_settings", sheet: SHEETS.APP_SETTINGS },
        { key: "roles", sheet: SHEETS.ROLES },
        { key: "users", sheet: SHEETS.USERS },
        { key: "master_prodi", sheet: SHEETS.MASTER_PRODI },
        { key: "master_kaprodi", sheet: SHEETS.MASTER_KAPRODI },
        { key: "master_dosen", sheet: SHEETS.MASTER_DOSEN },
        { key: "master_pejabat", sheet: SHEETS.MASTER_PEJABAT },
        { key: "custom_masters", sheet: SHEETS.CUSTOM_MASTERS },
        { key: "custom_master_items", sheet: SHEETS.CUSTOM_MASTER_ITEMS },
        { key: "letter_types", sheet: SHEETS.LETTER_TYPES },
        { key: "form_fields", sheet: SHEETS.FORM_FIELDS },
        { key: "form_table_columns", sheet: SHEETS.FORM_TABLE_COLUMNS },
        { key: "nomor_induk_surat", sheet: SHEETS.NOMOR_INDUK_SURAT },
        { key: "submissions", sheet: SHEETS.SUBMISSIONS },
        { key: "email_outbox", sheet: SHEETS.EMAIL_OUTBOX },
        { key: "audit_logs", sheet: SHEETS.AUDIT_LOGS },
      ];
      const dataOut = {};
      const counts = {};
      exportSheets.forEach((it) => {
        const cleanRows = sheetAll_(it.sheet).map((r) => {
          const cp = { ...r };
          delete cp._rowIndex;
          return cp;
        });
        dataOut[it.key] = cleanRows;
        counts[it.key] = cleanRows.length;
      });
      logAudit_(u.email, u.role_code, "EXPORT_BACKUP", "FULL_JSON", `Sheets=${exportSheets.length}`);
      return {
        status: 200,
        data: {
          backup_meta: {
            app: "Persuratan Digital FITK UIN Jakarta",
            version: "2.0",
            exported_at: nowStr_(),
            exported_by: u.email,
            counts,
          },
          data: dataOut,
        },
      };
    }

    if (path === "/api/admin/restore" && method === "POST") {
      const pkg = body.backup && typeof body.backup === "object" ? body.backup : body;
      const dataIn = pkg.data && typeof pkg.data === "object" ? pkg.data : pkg;
      if (!dataIn || (!Array.isArray(dataIn.users) && !Array.isArray(dataIn.custom_masters) && !Array.isArray(dataIn.letter_types))) {
        return { status: 400, data: { error: "Format file JSON backup tidak valid." } };
      }
      const restoreMap = [
        { key: "app_settings", sheet: SHEETS.APP_SETTINGS },
        { key: "roles", sheet: SHEETS.ROLES },
        { key: "master_kaprodi", sheet: SHEETS.MASTER_KAPRODI },
        { key: "master_prodi", sheet: SHEETS.MASTER_PRODI },
        { key: "master_dosen", sheet: SHEETS.MASTER_DOSEN },
        { key: "master_pejabat", sheet: SHEETS.MASTER_PEJABAT },
        { key: "custom_masters", sheet: SHEETS.CUSTOM_MASTERS },
        { key: "custom_master_items", sheet: SHEETS.CUSTOM_MASTER_ITEMS },
        { key: "users", sheet: SHEETS.USERS },
        { key: "letter_types", sheet: SHEETS.LETTER_TYPES },
        { key: "form_fields", sheet: SHEETS.FORM_FIELDS },
        { key: "form_table_columns", sheet: SHEETS.FORM_TABLE_COLUMNS },
        { key: "nomor_induk_surat", sheet: SHEETS.NOMOR_INDUK_SURAT },
        { key: "submissions", sheet: SHEETS.SUBMISSIONS },
        { key: "email_outbox", sheet: SHEETS.EMAIL_OUTBOX },
        { key: "audit_logs", sheet: SHEETS.AUDIT_LOGS },
      ];
      const restored = {};
      restoreMap.forEach((it) => {
        if (Array.isArray(dataIn[it.key])) {
          sheetReplaceAll_(it.sheet, dataIn[it.key]);
          restored[it.key] = dataIn[it.key].length;
        }
      });
      // Ensure active superadmin stays available
      if (!sheetAll_(SHEETS.USERS).some((x) => String(x.email).toLowerCase() === String(u.email).toLowerCase())) {
        sheetAppend_(SHEETS.USERS, {
          id: u.id,
          nim_nip: u.nim_nip,
          nama_lengkap: u.nama_lengkap,
          email: u.email,
          password_salt: u.password_salt,
          password_hash: u.password_hash,
          no_hp: u.no_hp,
          prodi_id: u.prodi_id || "",
          role_code: "SUPERADMIN",
          status: "ACTIVE",
          created_at: u.created_at || nowStr_(),
        });
      }
      invalidatePublicCaches_();
      logAudit_(u.email, u.role_code, "RESTORE_BACKUP", "FULL_JSON", JSON.stringify(restored));
      return { status: 200, data: { message: "Backup berhasil dipulihkan ke Google Sheets!", restored } };
    }

    if (path === "/api/admin/reset-default" && method === "POST") {
      if (String(body.confirm_text || "").trim().toUpperCase() !== "RESET") {
        return { status: 400, data: { error: "Ketik kata RESET pada kolom konfirmasi untuk melanjutkan." } };
      }
      const deleteLetters = body.delete_letters !== false;

      // 1. Trash uploaded & generated files in Google Drive (keep Spreadsheet DB & _SYSTEM_TEMPLATES seed files)
      let deletedFiles = 0;
      const oldSubs = sheetAll_(SHEETS.SUBMISSIONS);
      oldSubs.forEach((s) => {
        if (s.pdf_drive_id) {
          try {
            DriveApp.getFileById(s.pdf_drive_id).setTrashed(true);
            deletedFiles += 1;
          } catch (_) {}
        }
        parseJsonSafe_(s.files_json, []).forEach((fl) => {
          if (fl && fl.drive_file_id) {
            try {
              DriveApp.getFileById(fl.drive_file_id).setTrashed(true);
              deletedFiles += 1;
            } catch (_) {}
          }
        });
      });

      const trashFolderContents_ = (folderWrap) => {
        if (!folderWrap) return;
        try {
          const fls = folderWrap.getFiles();
          while (fls.hasNext()) {
            try {
              fls.next().setTrashed(true);
              deletedFiles += 1;
            } catch (_) {}
          }
          const subFlds = folderWrap.getFolders();
          while (subFlds.hasNext()) {
            const sf = subFlds.next();
            trashFolderContents_(sf);
            try {
              sf.setTrashed(true);
            } catch (_) {}
          }
        } catch (_) {}
      };

      try {
        const { root, arsip, staging, system } = getDriveFolders_();
        trashFolderContents_(staging);
        trashFolderContents_(arsip);
        const sysId = system.getId();
        const arsipId = arsip.getId();
        const stgId = staging.getId();
        const ssId = getSpreadsheet_().getId();
        const rootFlds = root.getFolders();
        while (rootFlds.hasNext()) {
          const rf = rootFlds.next();
          const rid = rf.getId();
          if (rid !== sysId && rid !== arsipId && rid !== stgId) {
            trashFolderContents_(rf);
            try {
              rf.setTrashed(true);
            } catch (_) {}
          }
        }
        const rootFiles = root.getFiles();
        while (rootFiles.hasNext()) {
          const rfFile = rootFiles.next();
          if (rfFile.getId() !== ssId) {
            try {
              rfFile.setTrashed(true);
              deletedFiles += 1;
            } catch (_) {}
          }
        }
        if (deleteLetters) {
          const sysFiles = system.getFiles();
          while (sysFiles.hasNext()) {
            const sf = sysFiles.next();
            if (/\.docx$/i.test(sf.getName())) {
              try {
                sf.setTrashed(true);
                deletedFiles += 1;
              } catch (_) {}
            }
          }
        }
      } catch (_) {}

      // 2. Wipe transactional, uploaded, generated, & non-superadmin users
      //    PRESERVE Master-Master & Custom Database (Prodi, Kaprodi, Dosen, Pejabat, Wilayah, Custom Masters)!
      sheetReplaceAll_(SHEETS.SUBMISSIONS, []);
      sheetReplaceAll_(SHEETS.NOMOR_INDUK_SURAT, []);
      sheetReplaceAll_(SHEETS.EMAIL_OUTBOX, []);
      sheetReplaceAll_(SHEETS.RESET_TOKENS, []);
      const keepSessions = sheetAll_(SHEETS.SESSIONS).filter((s) => s.token === token);
      sheetReplaceAll_(SHEETS.SESSIONS, keepSessions);
      const keepAdmins = sheetAll_(SHEETS.USERS).filter((x) => x.role_code === "SUPERADMIN");
      sheetReplaceAll_(SHEETS.USERS, keepAdmins);
      if (deleteLetters) {
        sheetReplaceAll_(SHEETS.FORM_TABLE_COLUMNS, []);
        sheetReplaceAll_(SHEETS.FORM_FIELDS, []);
        sheetReplaceAll_(SHEETS.LETTER_TYPES, []);
      }
      sheetReplaceAll_(SHEETS.AUDIT_LOGS, []);
      setSetting_("nomor_induk_last", "0");
      setSetting_("nomor_surat_digits", "0");
      invalidatePublicCaches_();
      logAudit_(u.email, u.role_code, "RESET_TO_DEFAULT", "SYSTEM", `deletedFiles=${deletedFiles}, deleteLetters=${deleteLetters}`);

      return {
        status: 200,
        data: {
          message: "Sistem berhasil di-reset ke kondisi default. Seluruh data pengajuan, berkas upload, PDF terbit, dan akun non-superadmin telah dihapus; Master Data & Custom Database tetap aman.",
          deleted_files_count: deletedFiles,
          preserved: {
            master_prodi: sheetAll_(SHEETS.MASTER_PRODI).length,
            master_kaprodi: sheetAll_(SHEETS.MASTER_KAPRODI).length,
            master_dosen: sheetAll_(SHEETS.MASTER_DOSEN).length,
            master_pejabat: sheetAll_(SHEETS.MASTER_PEJABAT).length,
            custom_masters: sheetAll_(SHEETS.CUSTOM_MASTERS).length,
            custom_master_items: sheetAll_(SHEETS.CUSTOM_MASTER_ITEMS).length,
          },
        },
      };
    }
  }

  return { status: 404, data: { error: `Endpoint ${method} ${path} tidak ditemukan.` } };
}
