/**
 * Google Drive Folder Besar Engine, Validasi Form & Upload, PDF Generator (Google Docs / HTML), & MailApp
 */

function sendEmailAndLog_(recipient, subject, body, triggerType, nomorAjuan) {
  let status = "SENT_MAILAPP";
  try {
    if (recipient) {
      MailApp.sendEmail({
        to: String(recipient).trim(),
        subject: String(subject || "[Persuratan FITK]"),
        body: String(body || ""),
      });
    }
  } catch (err) {
    status = `LOGGED_ONLY (${err.message || err})`;
  }
  sheetAppend_(SHEETS.EMAIL_OUTBOX, {
    recipient_email: recipient || "",
    subject: subject || "",
    body_text: body || "",
    trigger_type: triggerType || "SYSTEM",
    related_nomor_ajuan: nomorAjuan || "",
    status,
    sent_at: nowStr_(),
  });
}

function logAudit_(actorEmail, actorRole, action, target, detail) {
  sheetAppend_(SHEETS.AUDIT_LOGS, {
    actor_email: actorEmail || "-",
    actor_role: actorRole || "-",
    action: action || "-",
    target: target || "",
    detail: detail || "",
    created_at: nowStr_(),
  });
}

function renderTemplateVars_(template, varsMap) {
  let out = String(template || "");
  Object.keys(varsMap || {}).forEach((k) => {
    const token = `{{${k}}}`;
    out = out.split(token).join(String(varsMap[k] !== undefined && varsMap[k] !== null ? varsMap[k] : ""));
  });
  return out;
}

function saveBase64UploadToDrive_(targetFolder, filename, base64DataUrl) {
  const parts = String(base64DataUrl || "").split(",");
  const b64 = parts[parts.length - 1];
  const bytes = Utilities.base64Decode(b64);
  const blob = Utilities.newBlob(bytes, null, filename);
  const file = targetFolder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (_) {}
  return {
    drive_file_id: file.getId(),
    drive_url: file.getUrl(),
    size_bytes: bytes.length,
  };
}

function extractDocxPlaceholdersFromBytes_(base64DataUrl) {
  const b64 = String(base64DataUrl || "").split(",").pop();
  const bytes = Utilities.base64Decode(b64);
  const zipBlob = Utilities.newBlob(bytes, "application/zip", "template.docx");
  const placeholders = new Set();
  let previewText = "";
  try {
    const entries = Utilities.unzip(zipBlob);
    const docEntry = entries.find((e) => e.getName() === "word/document.xml");
    if (docEntry) {
      const xmlStr = docEntry.getDataAsString("UTF-8");
      const plain = xmlStr.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      previewText = plain.slice(0, 2000);
      const re = /\{\{([^}]+)\}\}/g;
      let m;
      while ((m = re.exec(plain)) !== null) {
        placeholders.add(m[1].trim());
      }
    }
  } catch (_) {}
  return {
    bytes,
    placeholders: Array.from(placeholders).sort(),
    previewText,
  };
}

function validateAndNormalizeSubmission_(letter, fields, allTableCols, rawPayload, rawTableRows, rawFiles, existingFiles) {
  const cleanPayload = {};
  const cleanTables = {};
  let stagedFiles = (existingFiles || []).slice();
  const existingByKey = {};
  stagedFiles.forEach((sf) => {
    existingByKey[sf.field_key] = sf;
  });

  const activeFields = (fields || [])
    .filter((f) => f.status === "Aktif")
    .sort((a, b) => Number(a.order_no) - Number(b.order_no));

  for (let i = 0; i < activeFields.length; i++) {
    const f = activeFields[i];
    const key = f.placeholder_key;
    const label = f.label;
    const cat = String(f.category || "TEXT").toUpperCase();
    const req = Boolean(Number(f.is_required));

    if (cat === "UPLOAD") {
      const fObj = (rawFiles || {})[key];
      if (fObj && fObj.base64) {
        const fname = String(fObj.name || "upload.bin");
        const ext = fname.includes(".") ? fname.split(".").pop().toLowerCase() : "";
        const allowed = String(f.allowed_extensions || "")
          .split(",")
          .map((x) => x.trim().toLowerCase().replace(/^\./, ""))
          .filter(Boolean);
        if (allowed.length && !allowed.includes(ext)) {
          return { error: `Ekstensi file '${label}' harus salah satu dari: ${allowed.join(", ").toUpperCase()}` };
        }
        const b64 = String(fObj.base64).split(",").pop();
        const decoded = Utilities.base64Decode(b64);
        const maxMb = Number(f.max_file_size_mb || 2.0);
        if (decoded.length > maxMb * 1024 * 1024) {
          return { error: `Ukuran file '${label}' melebihi batas maksimal ${maxMb} MB.` };
        }
        stagedFiles = stagedFiles.filter((sf) => sf.field_key !== key);
        stagedFiles.push({
          field_key: key,
          label,
          original_name: fname,
          ext,
          prefix: f.file_prefix || "DOC",
          size_bytes: decoded.length,
          base64: fObj.base64,
        });
      } else if (existingByKey[key]) {
        // pertahankan berkas lama saat revisi
      } else if (req) {
        return { error: `Berkas '${label}' wajib diunggah.` };
      }
      continue;
    }

    if (cat === "COLUMN_GROUP") {
      const rows = (rawTableRows || {})[key] || [];
      if (req && (!Array.isArray(rows) || rows.length === 0)) {
        return { error: `'${label}' minimal harus memiliki 1 baris data.` };
      }
      const cols = (allTableCols || [])
        .filter((c) => Number(c.field_id) === Number(f.id))
        .sort((a, b) => Number(a.order_no) - Number(b.order_no));

      const cleanedRows = [];
      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx] || {};
        const cRow = {};
        for (let ci = 0; ci < cols.length; ci++) {
          const col = cols[ci];
          const ch = col.col_header;
          const rawCv = row[ch];
          let v = "";
          if (Array.isArray(rawCv)) {
            let items = rawCv.map((x) => String(x).trim()).filter(Boolean);
            if (items.includes("__OTHER__")) {
              const oth = String(row[`${ch}__other`] || "").trim();
              items = oth ? items.map((x) => (x === "__OTHER__" ? oth : x)) : items.filter((x) => x !== "__OTHER__");
            }
            v = items.join(", ");
          } else {
            v = String(rawCv || "").trim();
            if (v === "__OTHER__") {
              v = String(row[`${ch}__other`] || "").trim();
            }
          }

          if (Number(col.is_required) && !v) {
            return { error: `Baris ${rIdx + 1} pada '${label}': kolom '${ch}' wajib diisi.` };
          }
          if (v) {
            if (Number(col.is_number_only) && !/^\d+$/.test(v)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' hanya boleh berisi angka.` };
            }
            if (col.min_digit && v.length < Number(col.min_digit)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' minimal ${col.min_digit} karakter/digit.` };
            }
            if (col.max_digit && v.length > Number(col.max_digit)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' maksimal ${col.max_digit} karakter/digit.` };
            }
            const cfmt = col.input_format || "PLAIN";
            if (cfmt === "EMAIL" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': format email pada '${ch}' tidak valid.` };
            }
            if (cfmt === "DECIMAL" && isNaN(Number(v.replace(",", ".")))) {
              return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' harus berupa angka desimal valid.` };
            }
            v = applyTextCase_(v, col.text_case);
          }
          cRow[ch] = v;
        }
        cleanedRows.push(cRow);
      }
      cleanTables[key] = cleanedRows;
      continue;
    }

    // Category TEXT / Choice
    const rawVal = (rawPayload || {})[key];
    let valStr = "";
    if (Array.isArray(rawVal)) {
      let items = rawVal.map((x) => String(x).trim()).filter(Boolean);
      if (items.includes("__OTHER__")) {
        const othTxt = String((rawPayload || {})[`${key}__other`] || "").trim();
        items = othTxt ? items.map((x) => (x === "__OTHER__" ? othTxt : x)) : items.filter((x) => x !== "__OTHER__");
      }
      valStr = items.join(", ");
    } else {
      valStr = String(rawVal || "").trim();
      if (valStr === "__OTHER__") {
        valStr = String((rawPayload || {})[`${key}__other`] || "").trim();
      }
    }

    if (req && !valStr) {
      return { error: `Field '${label}' wajib diisi.` };
    }

    if (valStr) {
      if (Number(f.is_number_only) && !/^\d+$/.test(valStr)) {
        return { error: `Field '${label}' hanya boleh berisi angka.` };
      }
      if (f.min_digit && valStr.length < Number(f.min_digit)) {
        return { error: `Field '${label}' minimal ${f.min_digit} karakter/digit.` };
      }
      if (f.max_digit && valStr.length > Number(f.max_digit)) {
        return { error: `Field '${label}' maksimal ${f.max_digit} karakter/digit.` };
      }
      const fmt = f.input_format || "PLAIN";
      if (fmt === "EMAIL" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(valStr)) {
        return { error: `Format email pada '${label}' tidak valid.` };
      }
      if (fmt === "DECIMAL" && isNaN(Number(valStr.replace(",", ".")))) {
        return { error: `Field '${label}' harus berupa angka desimal valid (mis. 3.85).` };
      }
      valStr = applyTextCase_(valStr, f.text_case);
    }
    cleanPayload[key] = valStr;
  }

  return { error: null, cleanPayload, cleanTables, stagedFiles };
}

function resolveProdiAndKaprodi_(payload, fallbackProdiId) {
  const prodiList = sheetAll_(SHEETS.MASTER_PRODI);
  const kaprodiList = sheetAll_(SHEETS.MASTER_KAPRODI);
  const prodiVal = String(payload["Program Studi"] || "").trim();
  const jenjangVal = String(payload["Jenjang"] || "").trim();

  let prodiRow = null;
  if (prodiVal) {
    prodiRow = prodiList.find(
      (p) =>
        String(p.nama_lengkap_upper).toUpperCase() === prodiVal.toUpperCase() ||
        String(p.nama_prodi).toUpperCase() === prodiVal.toUpperCase()
    );
  }
  if (!prodiRow && fallbackProdiId) {
    prodiRow = prodiList.find((p) => Number(p.id) === Number(fallbackProdiId));
  }

  let kapInfo = { nama_kaprodi: "Ketua Program Studi", nip_kaprodi: "-", tugas_tambahan: "" };
  if (prodiRow) {
    if (prodiRow.kaprodi_id) {
      const krow = kaprodiList.find((k) => Number(k.id) === Number(prodiRow.kaprodi_id));
      if (krow) {
        kapInfo = {
          nama_kaprodi: krow.nama_kaprodi,
          nip_kaprodi: krow.nip_nrp,
          tugas_tambahan: krow.tugas_tambahan,
        };
      }
    }
    return {
      prodiId: prodiRow.id,
      prodiNama: prodiVal || prodiRow.nama_lengkap_upper,
      jenjang: jenjangVal || prodiRow.jenjang,
      kapInfo,
    };
  }

  return { prodiId: fallbackProdiId || "", prodiNama: prodiVal, jenjang: jenjangVal, kapInfo };
}

function generatePdfBlobForLetter_(sub, letter, enriched, tablesDict, signer, viewUrl, targetFolder) {
  const docId = extractDriveId_(letter.template_link);
  const pdfFileName = `${safeFsName_(letter.kode, 16)} - ${safeFsName_(sub.nama_pemohon, 24)} - ${safeFsName_(sub.nomor_ajuan, 28)}.pdf`;

  // Mode 1: Gunakan Google Docs Template resmi jika template_link berisi ID / URL Google Docs
  if (docId) {
    try {
      const tplFile = DriveApp.getFileById(docId);
      const copyFile = tplFile.makeCopy(`_TMP_${sub.nomor_ajuan}`, targetFolder);
      const doc = DocumentApp.openById(copyFile.getId());
      const body = doc.getBody();

      Object.keys(enriched).forEach((k) => {
        const escapedKey = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        body.replaceText(`\\{\\{${escapedKey}\\}\\}`, String(enriched[k] || "-"));
      });
      body.replaceText("\\{\\{Nama Kaprodi\\}\\}", signer.nama || "-");
      body.replaceText("\\{\\{NIP Kaprodi\\}\\}", signer.nip || "-");
      body.replaceText("\\{\\{Link View Surat\\}\\}", viewUrl || "");

      // Append attachment tables if any
      Object.keys(tablesDict || {}).forEach((gname) => {
        const trows = tablesDict[gname];
        if (trows && trows.length > 0) {
          body.appendPageBreak();
          body.appendParagraph(`Lampiran: ${gname}`).setHeading(DocumentApp.ParagraphHeading.HEADING3);
          const headers = ["No"].concat(Object.keys(trows[0]));
          const matrix = [headers].concat(
            trows.map((tr, i) => [String(i + 1)].concat(Object.keys(trows[0]).map((c) => String(tr[c] || "-"))))
          );
          body.appendTable(matrix);
        }
      });

      doc.saveAndClose();
      const pdfBlob = copyFile.getAs("application/pdf").setName(pdfFileName);
      const savedPdf = targetFolder.createFile(pdfBlob);
      copyFile.setTrashed(true);
      try {
        savedPdf.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (_) {}
      return savedPdf;
    } catch (_) {
      // Fallback gracefully ke generator HTML->PDF
    }
  }

  // Mode 2: Render Official HTML-to-PDF dengan tema warna, Kop FITK, QR, TTD & Tabel Kelompok
  const tplCfg = parseJsonSafe_(letter.template_body_json, {});
  const accent = letter.theme_color_hex || "#0D949E";
  const kvRows = [];
  if (tplCfg.kv_keys && tplCfg.kv_keys.length) {
    tplCfg.kv_keys.forEach((pair) => {
      kvRows.push([pair[0], enriched[pair[1]] || "-"]);
    });
  } else {
    Object.keys(enriched).forEach((k) => {
      if (!["Email Aktif", "Nomor Surat", "Nomor Ajuan", "Tanggal Surat", "Bulan", "Tahun", "Nama Kaprodi", "NIP Kaprodi", "TTL", "JENJANG_PRODI", "ALAMAT_LENGKAP"].includes(k) && !k.endsWith("__other")) {
        kvRows.push([k, enriched[k]]);
      }
    });
  }

  const kvHtml = kvRows
    .map(([l, v]) => `<tr><td style="width:180px;padding:3px 6px;font-weight:bold;">${l}</td><td style="width:12px;">:</td><td style="padding:3px 6px;">${v || "-"}</td></tr>`)
    .join("");

  const bodyHtml = (tplCfg.body || ["adalah benar civitas Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta."])
    .map((p) => `<p style="line-height:1.6;margin:8px 0;">${renderTemplateVars_(p, enriched)}</p>`)
    .join("");

  let tablesHtml = "";
  Object.keys(tablesDict || {}).forEach((gname) => {
    const trows = tablesDict[gname];
    if (trows && trows.length) {
      const cols = Object.keys(trows[0]);
      tablesHtml += `
        <div style="page-break-before:always;padding-top:16px;">
          <h3 style="margin-bottom:8px;">Lampiran: ${gname}</h3>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead>
              <tr style="background:${accent};color:#fff;">
                <th style="border:1px solid #cbd5e1;padding:6px;">No</th>
                ${cols.map((c) => `<th style="border:1px solid #cbd5e1;padding:6px;">${c}</th>`).join("")}
              </tr>
            </thead>
            <tbody>
              ${trows
                .map(
                  (r, i) => `<tr><td style="border:1px solid #cbd5e1;padding:6px;">${i + 1}</td>${cols
                    .map((c) => `<td style="border:1px solid #cbd5e1;padding:6px;">${r[c] || "-"}</td>`)
                    .join("")}</tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }
  });

  const htmlDoc = `
    <html><body style="font-family:Arial,sans-serif;font-size:12px;color:#111827;padding:28px 36px;">
      <div style="text-align:center;border-bottom:3px solid ${accent};padding-bottom:10px;margin-bottom:18px;">
        <div style="font-size:12px;font-weight:bold;">KEMENTERIAN AGAMA REPUBLIK INDONESIA</div>
        <div style="font-size:14px;font-weight:bold;">UIN SYARIF HIDAYATULLAH JAKARTA</div>
        <div style="font-size:15px;font-weight:bold;color:${accent};">FAKULTAS ILMU TARBIYAH DAN KEGURUAN</div>
        <div style="font-size:10px;color:#475569;">Jl. Ir. H. Juanda No. 95 Ciputat 15412 • fitk.uinjkt.ac.id</div>
      </div>
      <div style="text-align:center;margin-bottom:16px;">
        <div style="font-size:15px;font-weight:bold;text-decoration:underline;">${(tplCfg.title || letter.nama_surat).toUpperCase()}</div>
        <div style="font-size:12px;font-weight:bold;">Nomor: ${enriched["Nomor Surat"]}</div>
      </div>
      <p>Dekan Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta menerangkan bahwa:</p>
      <table style="width:100%;margin:10px 0;">${kvHtml}</table>
      ${bodyHtml}
      <table style="width:100%;margin-top:28px;">
        <tr>
          <td style="width:50%;vertical-align:bottom;">
            ${generateQrSvgTag_(viewUrl)}
            <div style="font-size:9px;color:#64748b;margin-top:4px;">Verifikasi Daring: ${sub.nomor_ajuan}</div>
          </td>
          <td style="width:50%;vertical-align:top;">
            <div>Jakarta, ${enriched["Tanggal Surat"]}</div>
            <div>${signer.a_n || "a.n. Dekan"}</div>
            <div>${signer.jabatan || ""}</div>
            <div style="height:44px;"></div>
            <div style="font-weight:bold;text-decoration:underline;">${signer.nama || "-"}</div>
            <div style="font-size:11px;">NIP. ${signer.nip || "-"}</div>
          </td>
        </tr>
      </table>
      ${tablesHtml}
    </body></html>
  `;

  const pdfBlob = Utilities.newBlob(htmlDoc, "text/html", `${sub.nomor_ajuan}.html`)
    .getAs("application/pdf")
    .setName(pdfFileName);
  const saved = targetFolder.createFile(pdfBlob);
  try {
    saved.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (_) {}
  return saved;
}

function finalizeAndPublishLetter_(subId, letter, baseUrl, verifiedByEmail) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sub = sheetAll_(SHEETS.SUBMISSIONS).find((s) => Number(s.id) === Number(subId));
    if (!sub) throw new Error("Data pengajuan tidak ditemukan.");

    const payload = parseJsonSafe_(sub.payload_json, {});
    const tablesRaw = parseJsonSafe_(sub.table_rows_json, {});
    const tablesDict = Array.isArray(tablesRaw) ? { "Tabel Lampiran": tablesRaw } : tablesRaw;
    const filesList = parseJsonSafe_(sub.files_json, []);
    const dtInfo = formatIndoDate_();

    // Global LockService Numbering with explicit yearly counter
    let nextUrut = Number(sub.nomor_induk || 0);
    if (!nextUrut) {
      const rawLast = getSetting_("nomor_induk_last", "");
      let curLast;
      if (rawLast !== "") {
        curLast = Number(rawLast);
      } else {
        const allInduk = sheetAll_(SHEETS.NOMOR_INDUK_SURAT);
        curLast = allInduk.reduce((mx, r) => Math.max(mx, Number(r.nomor_urut || 0)), 227);
      }
      nextUrut = curLast + 1;
      setSetting_("nomor_induk_last", String(nextUrut));
    }

    const nomorSuratResmi = String(
      letter.nomor_surat_pattern || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}"
    )
      .split("{{NOMOR}}").join(String(nextUrut))
      .split("{{BULAN_ROMAWI}}").join(dtInfo.bulanRomawi)
      .split("{{BULAN_ANGKA}}").join(dtInfo.bulan2Digit)
      .split("{{TAHUN}}").join(dtInfo.tahun);

    // Create Folder Besar / Kode Surat / Subfolder Surat
    const { root } = getDriveFolders_();
    const folderBesarName = safeFsName_(letter.folder_besar || FOLDER_BESAR_DEFAULT, 32);
    const fBesar = getOrCreateChildFolder_(root, folderBesarName);
    const fKode = getOrCreateChildFolder_(fBesar, safeFsName_(letter.kode, 20));
    const subPat = String(letter.subfolder_pattern || "{{NOMOR_AJUAN}} - {{NAMA}}")
      .split("{{NOMOR_AJUAN}}").join(sub.nomor_ajuan)
      .split("{{NAMA}}").join(safeFsName_(sub.nama_pemohon, 24))
      .split("{{KODE}}").join(letter.kode);
    const subFolderName = safeFsName_(subPat, 48);
    const targetSubFolder = getOrCreateChildFolder_(fKode, subFolderName);
    const subRel = `${folderBesarName}/${safeFsName_(letter.kode, 20)}/${subFolderName}`;

    // Move staging uploaded files into targetSubFolder
    const updatedFiles = filesList.map((fitem) => {
      if (fitem.drive_file_id) {
        try {
          DriveApp.getFileById(fitem.drive_file_id).moveTo(targetSubFolder);
        } catch (_) {}
      }
      return { ...fitem, rel_path: `${subRel}/${fitem.saved_name || "file"}` };
    });

    // Resolve Signer
    const resolved = resolveProdiAndKaprodi_(payload, sub.prodi_id);
    let signer = { a_n: "a.n. Dekan", jabatan: "", nama: "", nip: "-" };
    if (letter.pejabat_kode === "KAPRODI") {
      signer = {
        a_n: "a.n. Dekan",
        jabatan: `Ketua Program Studi ${sub.prodi_nama}`,
        nama: resolved.kapInfo.nama_kaprodi,
        nip: resolved.kapInfo.nip_kaprodi,
      };
    } else {
      const pej = sheetAll_(SHEETS.MASTER_PEJABAT).find((p) => p.kode === letter.pejabat_kode);
      if (pej) {
        signer = { a_n: pej.a_n, jabatan: pej.jabatan, nama: pej.nama_pejabat, nip: pej.nip };
      }
    }

    const viewUrl = `${baseUrl}/?page=surat&no=${encodeURIComponent(sub.nomor_ajuan)}&sig=${sub.qr_sig}`;
    const enriched = {
      ...payload,
      "Nomor Surat": nomorSuratResmi,
      "Nomor Ajuan": sub.nomor_ajuan,
      "Tanggal Surat": dtInfo.tanggal,
      Bulan: dtInfo.bulanRomawi,
      Tahun: dtInfo.tahun,
      "Nama Kaprodi": resolved.kapInfo.nama_kaprodi,
      "NIP Kaprodi": resolved.kapInfo.nip_kaprodi,
    };

    const pdfFile = generatePdfBlobForLetter_(sub, letter, enriched, tablesDict, signer, viewUrl, targetSubFolder);
    const pdfRel = `${subRel}/${pdfFile.getName()}`;
    const pdfUrl = pdfFile.getUrl();

    // Record / Update Nomor Induk Surat (match by nomor_ajuan for safe yearly resets)
    const existInduk = sheetAll_(SHEETS.NOMOR_INDUK_SURAT).find(
      (n) => String(n.nomor_ajuan) === String(sub.nomor_ajuan)
    );
    const judulSurat = `${letter.nama_surat} - ${sub.nama_pemohon}`;
    if (existInduk) {
      sheetUpdateBy_(SHEETS.NOMOR_INDUK_SURAT, "id", existInduk.id, {
        nomor_urut: nextUrut,
        nomor_surat_resmi: nomorSuratResmi,
        status: "Surat Terbit",
        view_url: viewUrl,
        pdf_rel_path: pdfRel,
        subfolder_rel_path: subRel,
      });
    } else {
      sheetAppend_(SHEETS.NOMOR_INDUK_SURAT, {
        nomor_urut: nextUrut,
        nomor_surat_resmi: nomorSuratResmi,
        nomor_ajuan: sub.nomor_ajuan,
        letter_code: letter.kode,
        jenis_surat: letter.nama_surat,
        nama_pemohon: sub.nama_pemohon,
        judul_surat: judulSurat,
        issued_at: nowStr_(),
        status: "Surat Terbit",
        view_url: viewUrl,
        pdf_rel_path: pdfRel,
        subfolder_rel_path: subRel,
      });
    }

    sheetUpdateBy_(SHEETS.SUBMISSIONS, "id", sub.id, {
      status_verifikasi: "Diterima",
      status_surat: "Surat Terbit",
      verified_by: verifiedByEmail,
      verified_at: nowStr_(),
      nomor_induk: nextUrut,
      nomor_surat_resmi: nomorSuratResmi,
      tanggal_surat: dtInfo.tanggal,
      bulan: dtInfo.bulanRomawi,
      tahun: dtInfo.tahun,
      subfolder_rel_path: subRel,
      subfolder_drive_id: targetSubFolder.getId(),
      pdf_rel_path: pdfRel,
      pdf_drive_id: pdfFile.getId(),
      pdf_drive_url: pdfUrl,
      files_json: JSON.stringify(updatedFiles),
      updated_at: nowStr_(),
    });

    // Send email via MailApp
    const evars = {
      "Nama Lengkap": sub.nama_pemohon,
      "NIM Mahasiswa": sub.nim_pemohon,
      "Nomor Ajuan": sub.nomor_ajuan,
      "Nomor Surat": nomorSuratResmi,
      "Link PDF": pdfUrl,
      "Link View Surat": viewUrl,
      Catatan: sub.catatan || "-",
    };
    const subj = renderTemplateVars_(letter.email_subject_approved || `[Terbit] ${letter.nama_surat}`, evars);
    const body = renderTemplateVars_(letter.email_body_approved || "Surat terbit: {{Link PDF}}", evars);
    sendEmailAndLog_(sub.email_pemohon, subj, body, "Diterima", sub.nomor_ajuan);

    return {
      nomor_ajuan: sub.nomor_ajuan,
      nomor_induk: nextUrut,
      nomor_surat_resmi: nomorSuratResmi,
      subfolder_rel_path: subRel,
      subfolder_drive_url: targetSubFolder.getUrl(),
      pdf_url: pdfUrl,
      view_url: `/?page=surat&no=${encodeURIComponent(sub.nomor_ajuan)}&sig=${sub.qr_sig}`,
    };
  } finally {
    lock.releaseLock();
  }
}
