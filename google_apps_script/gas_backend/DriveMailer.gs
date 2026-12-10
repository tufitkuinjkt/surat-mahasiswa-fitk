/**
 * Google Drive Folder Besar Engine, Validasi Form & Upload, PDF Generator (Google Docs / HTML), & MailApp
 */

function buildBrandedHtmlEmail_(subject, plainBody, triggerType, meta) {
  const m = meta || {};
  const viewUrl = m.viewUrl || "";
  const pdfUrl = m.pdfUrl || "";
  const loginMatches = String(plainBody || "").match(/https?:\/\/[^\s]+/g) || [];
  const escapedBody = String(plainBody || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#0D949E;font-weight:bold;word-break:break-all;">$1</a>')
    .replace(/\n/g, "<br/>");

  let ctaHtml = "";
  if (viewUrl || pdfUrl) {
    ctaHtml = `<div style="margin:22px 0 8px 0;text-align:center;">`;
    if (viewUrl) {
      ctaHtml += `<a href="${viewUrl}" style="display:inline-block;margin:4px 6px;padding:11px 20px;background:#0D949E;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;border-radius:10px;">Buka View Surat (Verifikasi)</a>`;
    }
    if (pdfUrl) {
      ctaHtml += `<a href="${pdfUrl}" style="display:inline-block;margin:4px 6px;padding:11px 20px;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;border-radius:10px;">Unduh PDF Resmi (Google Drive)</a>`;
    }
    ctaHtml += `</div>`;
  } else if (loginMatches.length > 0 && String(triggerType || "").includes("Reset")) {
    const primaryUrl = loginMatches[loginMatches.length > 1 ? 1 : 0];
    ctaHtml = `<div style="margin:22px 0 8px 0;text-align:center;">
      <a href="${primaryUrl}" style="display:inline-block;padding:11px 22px;background:#0D949E;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;border-radius:10px;">Buka Halaman Reset Password</a>
    </div>`;
  }

  return `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f1f5f9;padding:24px 12px;color:#0f172a;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 18px rgba(15,23,42,0.06);">
        <div style="background:linear-gradient(135deg,#0f172a 0%,#0D949E 100%);padding:20px 24px;color:#ffffff;">
          <div style="font-size:10px;letter-spacing:1.4px;text-transform:uppercase;opacity:0.85;font-weight:bold;">
            Fakultas Ilmu Tarbiyah dan Keguruan • UIN Jakarta
          </div>
          <div style="font-size:17px;font-weight:800;margin-top:4px;">
            Persuratan Mahasiswa Digital FITK
          </div>
        </div>
        <div style="padding:24px;">
          <div style="display:inline-block;padding:4px 10px;background:#ecfeff;color:#0e7490;border:1px solid #a5f3fc;border-radius:8px;font-size:11px;font-weight:bold;margin-bottom:12px;">
            ${String(triggerType || "NOTIFIKASI").replace(/_/g, " ")}
          </div>
          <h2 style="margin:0 0 14px 0;font-size:16px;color:#0f172a;">${String(subject || "")}</h2>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #0D949E;border-radius:10px;padding:14px 16px;font-size:13px;line-height:1.65;color:#334155;">
            ${escapedBody}
          </div>
          ${ctaHtml}
        </div>
        <div style="background:#0f172a;color:#94a3b8;padding:14px 24px;font-size:11px;text-align:center;">
          &copy; Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist
        </div>
      </div>
    </div>
  `;
}

function sendEmailAndLog_(recipient, subject, body, triggerType, nomorAjuan, meta) {
  let status = "SENT_MAILAPP";
  const htmlBody = buildBrandedHtmlEmail_(subject, body, triggerType, meta);
  try {
    if (recipient) {
      MailApp.sendEmail({
        to: String(recipient).trim(),
        subject: String(subject || "[Persuratan FITK]"),
        body: String(body || ""),
        htmlBody,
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
            const cfmt = col.input_format || "PLAIN";
            if (Number(col.is_number_only) && cfmt !== "DECIMAL" && !/^\d+$/.test(v)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' hanya boleh berisi angka.` };
            }
            if (cfmt === "DECIMAL" && !/^\d+([.,]\d+)?$/.test(v)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' harus berupa angka desimal valid (mis. 3,85 atau 3.85).` };
            }
            const lenChkC = cfmt === "DECIMAL" ? v.replace(/[.,]/g, "").length : v.length;
            if (col.min_digit && lenChkC < Number(col.min_digit)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' minimal ${col.min_digit} karakter/digit.` };
            }
            if (col.max_digit && lenChkC > Number(col.max_digit)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' maksimal ${col.max_digit} karakter/digit.` };
            }
            if (cfmt === "EMAIL" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
              return { error: `Baris ${rIdx + 1} pada '${label}': format email pada '${ch}' tidak valid.` };
            }
            if (cfmt === "TIME") {
              const mt = v.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
              if (!mt) return { error: `Baris ${rIdx + 1} pada '${label}': '${ch}' harus format waktu HH:MM.` };
              v = `${String(mt[1]).padStart(2, "0")}:${mt[2]}`;
            }
            if (cfmt === "DATE" || /^\d{4}-\d{2}-\d{2}$/.test(v)) {
              v = formatIndoDate_(v).tanggal;
            } else if (!["DECIMAL", "TIME"].includes(cfmt)) {
              v = applyTextCase_(v, col.text_case);
            }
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
      const fmt = f.input_format || "PLAIN";
      if (Number(f.is_number_only) && fmt !== "DECIMAL" && !/^\d+$/.test(valStr)) {
        return { error: `Field '${label}' hanya boleh berisi angka.` };
      }
      if (fmt === "DECIMAL" && !/^\d+([.,]\d+)?$/.test(valStr)) {
        return { error: `Field '${label}' harus berupa angka desimal valid (mis. 3,85 atau 3.85).` };
      }
      const lenChk = fmt === "DECIMAL" ? valStr.replace(/[.,]/g, "").length : valStr.length;
      if (f.min_digit && lenChk < Number(f.min_digit)) {
        return { error: `Field '${label}' minimal ${f.min_digit} karakter/digit.` };
      }
      if (f.max_digit && lenChk > Number(f.max_digit)) {
        return { error: `Field '${label}' maksimal ${f.max_digit} karakter/digit.` };
      }
      if (fmt === "EMAIL" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(valStr)) {
        return { error: `Format email pada '${label}' tidak valid.` };
      }
      if (fmt === "TIME") {
        const mt = valStr.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
        if (!mt) return { error: `Field '${label}' harus format waktu HH:MM.` };
        valStr = `${String(mt[1]).padStart(2, "0")}:${mt[2]}`;
      }
      if (fmt === "DATE" || /^\d{4}-\d{2}-\d{2}$/.test(valStr)) {
        valStr = formatIndoDate_(valStr).tanggal;
      } else if (!["DECIMAL", "TIME"].includes(fmt)) {
        valStr = applyTextCase_(valStr, f.text_case);
      }
    }
    cleanPayload[key] = valStr;
  }

  return { error: null, cleanPayload, cleanTables, stagedFiles };
}

function resolveProdiAndKaprodi_(payload, fallbackProdiId) {
  const pub = buildMastersPublicGas_();
  const prodiList = (pub && pub.prodi && pub.prodi.length) ? pub.prodi : sheetAll_(SHEETS.MASTER_PRODI);
  const kaprodiList = (pub && pub.kaprodi && pub.kaprodi.length) ? pub.kaprodi : sheetAll_(SHEETS.MASTER_KAPRODI);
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

function getCachedChildFolder_(parentFolder, cacheKeySuffix, childName) {
  const cKey = `fld_${sha256Hex_(cacheKeySuffix).slice(0, 20)}`;
  const cached = cacheGetJson_(cKey);
  if (cached && cached.id) {
    try {
      return DriveApp.getFolderById(cached.id);
    } catch (_) {}
  }
  const fld = getOrCreateChildFolder_(parentFolder, childName);
  cachePutJson_(cKey, { id: fld.getId() }, 21600);
  return fld;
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
      // Read full document text ONCE so we skip RPC calls for placeholders not present in this template!
      const bodyText = body.getText() || "";

      Object.keys(enriched).forEach((k) => {
        if (bodyText.indexOf(`{{${k}}}`) !== -1) {
          const escapedKey = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          body.replaceText(`\\{\\{${escapedKey}\\}\\}`, String(enriched[k] || "-"));
        }
      });
      if (bodyText.indexOf("{{Nama Kaprodi}}") !== -1) body.replaceText("\\{\\{Nama Kaprodi\\}\\}", signer.nama || "-");
      if (bodyText.indexOf("{{NIP Kaprodi}}") !== -1) body.replaceText("\\{\\{NIP Kaprodi\\}\\}", signer.nip || "-");
      if (bodyText.indexOf("{{Link View Surat}}") !== -1) body.replaceText("\\{\\{Link View Surat\\}\\}", viewUrl || "");

      // Auto-insert QR Code into Google Docs Template using fast QuickChart endpoint
      try {
        if (typeof UrlFetchApp !== "undefined" && viewUrl) {
          const qrUrlImg = `https://quickchart.io/qr?size=150&margin=1&text=${encodeURIComponent(viewUrl)}`;
          const respQr = UrlFetchApp.fetch(qrUrlImg, { muteHttpExceptions: true });
          if (respQr.getResponseCode() >= 200 && respQr.getResponseCode() < 300) {
            const qrBlob = respQr.getBlob().setName(`QR_${sub.nomor_ajuan}.png`);
            let placedQr = false;
            ["QR_CODE", "QR Code", "QR"].forEach((rawTag) => {
              if (bodyText.indexOf(`{{${rawTag}}}`) === -1) return;
              const hit = body.findText(`\\{\\{${rawTag}\\}\\}`);
              if (hit) {
                const el = hit.getElement();
                const par = el.getParent().asParagraph();
                el.asText().setText("");
                const img = par.insertInlineImage(0, qrBlob);
                img.setWidth(90).setHeight(90);
                placedQr = true;
              }
            });
            if (!placedQr) {
              const pQr = body.appendParagraph("");
              const img = pQr.appendInlineImage(qrBlob);
              img.setWidth(85).setHeight(85);
              body.appendParagraph(`Verifikasi Keaslian Surat: ${viewUrl}`).setFontSize(8);
            }
          }
        }
      } catch (_) {}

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

function finalizeAndPublishLetter_(subId, letter, baseUrl, verifiedByEmail, preloadedSub) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sub = preloadedSub || sheetAll_(SHEETS.SUBMISSIONS).find((s) => Number(s.id) === Number(subId));
    if (!sub) throw new Error("Data pengajuan tidak ditemukan.");

    const payload = parseJsonSafe_(sub.payload_json, {});
    const tablesRaw = parseJsonSafe_(sub.table_rows_json, {});
    const tablesDict = Array.isArray(tablesRaw) ? { "Tabel Lampiran": tablesRaw } : tablesRaw;
    const filesList = parseJsonSafe_(sub.files_json, []);
    const dtInfo = formatIndoDate_();

    // Global LockService Numbering with explicit yearly counter (fast property read!)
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
      setSetting_("nomor_induk_last", String(nextUrut), true);
    }

    const digitsCfg = Number(getSetting_("nomor_surat_digits", "0") || 0);
    const nomorUrutFmt = formatNomorUrut_(nextUrut, digitsCfg);
    const nomorSuratResmi = String(
      letter.nomor_surat_pattern || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}"
    )
      .split("{{NOMOR}}").join(nomorUrutFmt)
      .split("{{BULAN_ROMAWI}}").join(dtInfo.bulanRomawi)
      .split("{{BULAN_ANGKA}}").join(dtInfo.bulan2Digit)
      .split("{{TAHUN}}").join(dtInfo.tahun);

    // Create Folder Besar / Kode Surat / Subfolder Surat using cached parent folder lookups
    const { root } = getDriveFolders_();
    const folderBesarName = safeFsName_(letter.folder_besar || FOLDER_BESAR_DEFAULT, 32);
    const kodeSafe = safeFsName_(letter.kode, 20);
    const fBesar = getCachedChildFolder_(root, `fb_${folderBesarName}`, folderBesarName);
    const fKode = getCachedChildFolder_(fBesar, `fk_${folderBesarName}_${kodeSafe}`, kodeSafe);
    const subPat = String(letter.subfolder_pattern || "{{NOMOR_AJUAN}} - {{NAMA}}")
      .split("{{NOMOR_AJUAN}}").join(sub.nomor_ajuan)
      .split("{{NAMA}}").join(safeFsName_(sub.nama_pemohon, 24))
      .split("{{KODE}}").join(letter.kode);
    const subFolderName = safeFsName_(subPat, 48);
    const targetSubFolder = fKode.createFolder(subFolderName);
    const subRel = `${folderBesarName}/${kodeSafe}/${subFolderName}`;

    // Move staging uploaded files into targetSubFolder
    const updatedFiles = filesList.map((fitem) => {
      if (fitem.drive_file_id) {
        try {
          DriveApp.getFileById(fitem.drive_file_id).moveTo(targetSubFolder);
        } catch (_) {}
      }
      return { ...fitem, rel_path: `${subRel}/${fitem.saved_name || "file"}` };
    });

    // Resolve Signer using cached public masters where possible
    const pubMasters = buildMastersPublicGas_();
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
      const pej = (pubMasters.pejabat || []).find((p) => p.kode === letter.pejabat_kode) ||
        sheetAll_(SHEETS.MASTER_PEJABAT).find((p) => p.kode === letter.pejabat_kode);
      if (pej) {
        signer = { a_n: pej.a_n, jabatan: pej.jabatan, nama: pej.nama_pejabat, nip: pej.nip };
      }
    }

    const portalBase = baseUrl ? String(baseUrl).replace(/\/$/, "") : getPortalBaseUrl_();
    const viewUrl = `${portalBase}/?page=surat&no=${encodeURIComponent(sub.nomor_ajuan)}&sig=${sub.qr_sig}`;
    const enriched = {
      ...payload,
      "Nomor Surat": nomorSuratResmi,
      "Nomor Ajuan": sub.nomor_ajuan,
      "Tanggal Surat": dtInfo.tanggal,
      Bulan: dtInfo.bulanRomawi,
      Tahun: dtInfo.tahun,
      "Nama Kaprodi": resolved.kapInfo.nama_kaprodi,
      "NIP Kaprodi": resolved.kapInfo.nip_kaprodi,
      "Link View Surat": viewUrl,
    };
    Object.keys(enriched).forEach((ek) => {
      if (typeof enriched[ek] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(enriched[ek].trim())) {
        enriched[ek] = formatIndoDate_(enriched[ek].trim()).tanggal;
      }
    });

    const pdfFile = generatePdfBlobForLetter_(sub, letter, enriched, tablesDict, signer, viewUrl, targetSubFolder);
    const pdfRel = `${subRel}/${pdfFile.getName()}`;
    const pdfUrl = pdfFile.getUrl();

    // Record / Update Nomor Induk Surat (append directly for brand-new issuance to avoid full ledger read!)
    const existInduk = sub.nomor_induk
      ? sheetAll_(SHEETS.NOMOR_INDUK_SURAT).find((n) => String(n.nomor_ajuan) === String(sub.nomor_ajuan))
      : null;
    const judulSurat = `${letter.nama_surat} - ${sub.nama_pemohon}`;
    if (existInduk) {
      sheetUpdateBy_(SHEETS.NOMOR_INDUK_SURAT, "id", existInduk.id, {
        nomor_urut: nextUrut,
        nomor_surat_resmi: nomorSuratResmi,
        status: "Surat Terbit",
        view_url: viewUrl,
        pdf_rel_path: pdfUrl || pdfRel,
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
        pdf_rel_path: pdfUrl || pdfRel,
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

    // Send branded HTML email via MailApp (guaranteed View Surat + PDF Drive links)
    const evars = {
      "Nama Lengkap": sub.nama_pemohon,
      "NIM Mahasiswa": sub.nim_pemohon,
      "Nomor Ajuan": sub.nomor_ajuan,
      "Nomor Surat": nomorSuratResmi,
      "Link PDF": pdfUrl,
      "Link View Surat": viewUrl,
      Catatan: sub.catatan || "-",
    };
    const subj = renderTemplateVars_(letter.email_subject_approved || `[Terbit] ${letter.nama_surat} - {{Nomor Ajuan}}`, evars);
    let body = renderTemplateVars_(
      letter.email_body_approved || `Yth. ${sub.nama_pemohon},\n\nSurat Anda telah terbit.\nNomor Surat: ${nomorSuratResmi}\nLink PDF (Google Drive): ${pdfUrl}\nView Surat (Verifikasi): ${viewUrl}`,
      evars
    );
    if (viewUrl && !body.includes(viewUrl)) {
      body += `\n\nView Surat (Verifikasi): ${viewUrl}`;
    }
    if (pdfUrl && !body.includes(pdfUrl)) {
      body += `\nUnduh PDF Resmi (Google Drive): ${pdfUrl}`;
    }
    sendEmailAndLog_(sub.email_pemohon, subj, body, "Diterima", sub.nomor_ajuan, {
      viewUrl,
      pdfUrl,
      nomorAjuan: sub.nomor_ajuan,
      nomorSurat: nomorSuratResmi,
    });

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
