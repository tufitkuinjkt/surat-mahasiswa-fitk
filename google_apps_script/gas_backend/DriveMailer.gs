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
          ${String(getSetting_("footer_copyright", "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist") || "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist").replace(/</g, "&lt;")}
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

function computeSmartTableColWidths_(headers, dataRows, availW, tblFontSize) {
  const ncols = Math.max(1, headers.length);
  const fSize = Number(tblFontSize || 9);
  const mins = [];
  const ideals = [];

  for (let ci = 0; ci < ncols; ci++) {
    const hTxt = String(headers[ci] || "").trim();
    if (ci === 0 && hTxt.toLowerCase() === "no") {
      mins.push(24);
      ideals.push(28);
      continue;
    }
    const hWords = hTxt.split(/\s+/).filter(Boolean);
    const maxHWord = hWords.reduce((mx, w) => Math.max(mx, w.length), 2);
    const minHeaderW = maxHWord * (fSize * 0.58) + 10;

    let maxLen = hTxt.length;
    let maxWord = maxHWord;
    let hasSpaces = hTxt.includes(" ");
    (dataRows || []).slice(0, 35).forEach((row) => {
      const val = String((row && row[ci]) || "").trim();
      if (val.length > maxLen) maxLen = val.length;
      if (val.includes(" ")) hasSpaces = true;
      val.split(/\s+/).filter(Boolean).forEach((w) => {
        if (w.length > maxWord) maxWord = w.length;
      });
    });

    const cappedToken = Math.min(18, maxWord);
    const minDataW = (!hasSpaces && maxLen <= 16)
      ? Math.min(94, Math.max(34, maxLen * (fSize * 0.64) + 12))
      : Math.min(86, Math.max(34, cappedToken * (fSize * 0.56) + 11));

    const minW = Math.max(32, minHeaderW, minDataW);
    const effLen = Math.max(hTxt.length, Math.min(46, maxLen));
    const idealW = Math.max(minW, Math.min(185, effLen * (fSize * 0.48) + 14));
    mins.push(minW);
    ideals.push(idealW);
  }

  const sumMin = mins.reduce((a, b) => a + b, 0);
  if (sumMin >= availW) {
    const scale = availW / (sumMin || 1);
    return mins.map((m) => Math.max(20, Math.round(m * scale * 10) / 10));
  }
  const extraAvail = availW - sumMin;
  const extraWanted = ideals.map((id, i) => Math.max(0.5, id - mins[i]));
  const sumExtra = extraWanted.reduce((a, b) => a + b, 0) || 1;
  return mins.map((m, i) => Math.round((m + (extraWanted[i] / sumExtra) * extraAvail) * 10) / 10);
}

function styleDocTable_(table, headers, matrix, availW, accentHex) {
  const ncols = headers.length;
  const tblFontSize = ncols >= 7 ? 8.5 : (ncols >= 5 ? 9 : 9.5);
  const widths = computeSmartTableColWidths_(headers, matrix.slice(1), availW, tblFontSize);

  widths.forEach((w, ci) => {
    try {
      table.setColumnWidth(ci, w);
    } catch (_) {}
  });
  try {
    table.setBorderWidth(0.5);
    table.setBorderColor("#475569");
  } catch (_) {}

  const hdrBg = "#E5E7EB";
  const numRows = table.getNumRows();
  for (let r = 0; r < numRows; r++) {
    const rowEl = table.getRow(r);
    const isHdr = r === 0;
    const bg = isHdr ? hdrBg : (r % 2 === 0 ? "#F8FAFC" : "#FFFFFF");
    for (let c = 0; c < ncols; c++) {
      try {
        const cell = rowEl.getCell(c);
        cell.setBackgroundColor(bg);
        cell.setPaddingTop(isHdr ? 5 : 4);
        cell.setPaddingBottom(isHdr ? 5 : 4);
        cell.setPaddingLeft(5);
        cell.setPaddingRight(5);
        cell.setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
        const nCh = cell.getNumChildren();
        for (let k = 0; k < nCh; k++) {
          const ch = cell.getChild(k);
          if (ch.getType() === DocumentApp.ElementType.PARAGRAPH) {
            const par = ch.asParagraph();
            par.setSpacingBefore(0);
            par.setSpacingAfter(0);
            par.setLineSpacing(1.15);
            par.setAlignment(
              isHdr || (c === 0 && String(headers[0] || "").toLowerCase() === "no")
                ? DocumentApp.HorizontalAlignment.CENTER
                : DocumentApp.HorizontalAlignment.LEFT
            );
            const txt = par.editAsText();
            txt.setFontSize(tblFontSize);
            txt.setBold(isHdr);
            txt.setForegroundColor("#000000");
          }
        }
      } catch (_) {}
    }
  }
}

function insertTablesIntoDocBody_(body, tablesDict, accentHex) {
  const keys = Object.keys(tablesDict || {});
  if (!keys.length) return;

  // Enforce balanced 3 cm (85.04 pt) left & right margins across page width
  const MARGIN_3CM_PT = 85.04;
  let availW = 425.2;
  try {
    const pgW = body.getPageWidth();
    if (pgW && pgW > 240) {
      availW = Math.max(380, Math.round((pgW - MARGIN_3CM_PT * 2) * 10) / 10);
    }
  } catch (_) {}

  keys.forEach((gname) => {
    const trows = tablesDict[gname];
    if (!trows || !trows.length) return;
    const cols = Object.keys(trows[0]);
    const headers = ["No"].concat(cols);
    const matrix = [headers].concat(
      trows.map((tr, i) => [String(i + 1)].concat(cols.map((c) => String(tr[c] || "-"))))
    );

    const escaped = String(gname).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let hit = body.findText(`\\{\\{${escaped}\\}\\}`);
    if (!hit) {
      try {
        hit = body.findText(`(?i)\\{\\{\\s*${escaped}\\s*\\}\\}`);
      } catch (_) {}
    }

    let placed = false;
    if (hit) {
      try {
        let cur = hit.getElement();
        let childInContainer = null;
        while (cur && cur.getParent()) {
          const par = cur.getParent();
          const pType = par.getType();
          if (
            pType === DocumentApp.ElementType.BODY_SECTION ||
            pType === DocumentApp.ElementType.TABLE_CELL
          ) {
            childInContainer = cur;
            if (pType === DocumentApp.ElementType.BODY_SECTION) {
              const idx = body.getChildIndex(childInContainer);
              const rawTxt = childInContainer.asText ? childInContainer.asText().getText() : "";
              const stripped = rawTxt.replace(new RegExp(`\\{\\{\\s*${escaped}\\s*\\}\\}`, "gi"), "").trim();
              if (!stripped) {
                const table = body.insertTable(idx, matrix);
                styleDocTable_(table, headers, matrix, availW, accentHex);
                body.removeChild(childInContainer);
              } else {
                if (childInContainer.replaceText) {
                  try {
                    childInContainer.replaceText(`(?i)\\{\\{\\s*${escaped}\\s*\\}\\}`, "");
                  } catch (_) {
                    childInContainer.replaceText(`\\{\\{${escaped}\\}\\}`, "");
                  }
                }
                const table = body.insertTable(idx + 1, matrix);
                styleDocTable_(table, headers, matrix, availW, accentHex);
              }
              placed = true;
            } else if (pType === DocumentApp.ElementType.TABLE_CELL) {
              const cell = par.asTableCell();
              const idx = cell.getChildIndex(childInContainer);
              const rawTxt = childInContainer.asText ? childInContainer.asText().getText() : "";
              const stripped = rawTxt.replace(new RegExp(`\\{\\{\\s*${escaped}\\s*\\}\\}`, "gi"), "").trim();
              if (childInContainer.replaceText) {
                try {
                  childInContainer.replaceText(`(?i)\\{\\{\\s*${escaped}\\s*\\}\\}`, "");
                } catch (_) {
                  childInContainer.replaceText(`\\{\\{${escaped}\\}\\}`, "");
                }
              }
              const cellAvailW = Math.max(240, availW - 24);
              const table = cell.insertTable(idx + 1, matrix);
              styleDocTable_(table, headers, matrix, cellAvailW, accentHex);
              if (!stripped && cell.getNumChildren() > 2) {
                try {
                  cell.removeChild(childInContainer);
                } catch (_) {}
              }
              placed = true;
            }
            break;
          }
          cur = par;
        }
      } catch (_) {}
    }

    // Fallback when template doesn't have {{gname}}: place cleanly below letter text (no forced page break)
    if (!placed) {
      try {
        const pHead = body.appendParagraph(`Lampiran: ${gname}`);
        pHead.setBold(true).setFontSize(10).setSpacingBefore(12).setSpacingAfter(4);
      } catch (_) {}
      const table = body.appendTable(matrix);
      styleDocTable_(table, headers, matrix, availW, accentHex);
    }
  });
}

function renderHtmlTableBlock_(gname, trows, accent, withHeading) {
  const cols = Object.keys(trows[0]);
  const headers = ["No"].concat(cols);
  const matrixRows = trows.map((r, i) => [String(i + 1)].concat(cols.map((c) => String(r[c] || "-"))));
  const colWidthsPct = computeSmartTableColWidths_(headers, matrixRows, 100, 9);
  const tblSize = headers.length >= 7 ? "9.5px" : "10.5px";
  return `
    <div style="margin:12px 0;page-break-inside:avoid;">
      ${withHeading ? `<div style="font-weight:bold;font-size:11px;margin-bottom:6px;">Lampiran: ${gname}</div>` : ""}
      <table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:${tblSize};word-break:normal;overflow-wrap:break-word;">
        <colgroup>
          ${colWidthsPct.map((w) => `<col style="width:${w.toFixed(1)}%;" />`).join("")}
        </colgroup>
        <thead>
          <tr style="background:#e5e7eb;color:#000000;">
            ${headers.map((h, ci) => `<th style="border:1px solid #475569;padding:5px 4px;color:#000000;font-weight:bold;text-align:${ci === 0 ? "center" : "left"};">${h}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${matrixRows
            .map(
              (r, ri) => `<tr style="background:${ri % 2 === 1 ? "#f8fafc" : "#ffffff"};color:#000000;">${r
                .map((val, ci) => `<td style="border:1px solid #64748b;padding:4px 5px;color:#000000;text-align:${ci === 0 ? "center" : "left"};vertical-align:middle;">${val}</td>`)
                .join("")}</tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function extractGoogleDocPreviewLines_(docId) {
  if (!docId) return null;
  const cKey = `tpl_prev_v1_${docId}`;
  const cached = cacheGetJson_(cKey);
  if (cached && Array.isArray(cached.lines)) {
    return cached.lines;
  }
  try {
    const doc = DocumentApp.openById(docId);
    const body = doc.getBody();
    const lines = [];
    const n = body.getNumChildren();
    for (let i = 0; i < n; i++) {
      const ch = body.getChild(i);
      const t = ch.getType();
      if (t === DocumentApp.ElementType.PARAGRAPH || t === DocumentApp.ElementType.LIST_ITEM) {
        const txt = String(ch.asText().getText() || "").trim();
        if (txt) lines.push(txt);
      } else if (t === DocumentApp.ElementType.TABLE) {
        const tbl = ch.asTable();
        for (let r = 0; r < tbl.getNumRows(); r++) {
          const row = tbl.getRow(r);
          const cells = [];
          for (let c = 0; c < row.getNumCells(); c++) {
            const cTxt = String(row.getCell(c).getText() || "").trim();
            if (cTxt) cells.push(cTxt);
          }
          if (cells.length) lines.push(cells.join(" | "));
        }
      }
    }
    cachePutJson_(cKey, { lines }, 600);
    return lines;
  } catch (_) {
    return null;
  }
}

function buildEnrichedPayload_(payload, resolved, nomorSuratResmi, nomorAjuan, dtInfo, viewUrl) {
  const cp = payload || {};
  const enriched = {
    ...cp,
    "Nomor Surat": nomorSuratResmi || "",
    "Nomor Ajuan": nomorAjuan || "",
    "Tanggal Surat": dtInfo.tanggal,
    Bulan: dtInfo.bulanRomawi,
    Tahun: dtInfo.tahun,
    "Nama Kaprodi": resolved.kapInfo.nama_kaprodi,
    "NIP Kaprodi": resolved.kapInfo.nip_kaprodi,
    "Link View Surat": viewUrl || "",
    TTL: `${cp["Tempat Lahir"] || "-"}, ${cp["Tanggal Lahir"] || "-"}`,
    JENJANG_PRODI: `${cp["Jenjang"] || resolved.jenjang || ""} - ${cp["Program Studi"] || resolved.prodiNama || ""}`.replace(/^[\s-]+|[\s-]+$/g, ""),
    ALAMAT_LENGKAP: [
      cp["Alamat"] || "",
      (cp["RT"] || cp["RW"]) ? `RT ${cp["RT"] || ""}/RW ${cp["RW"] || ""}` : "",
      cp["Desa/Kelurahan"] || "",
      cp["Kecamatan"] || "",
      cp["Kabupaten/Kota"] || "",
      cp["Provinsi"] || "",
      cp["Kode Pos"] || "",
    ].filter(Boolean).join(", "),
  };
  Object.keys(enriched).forEach((ek) => {
    if (typeof enriched[ek] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(enriched[ek].trim())) {
      enriched[ek] = formatIndoDate_(enriched[ek].trim()).tanggal;
    }
  });
  return enriched;
}

function replacePlaceholdersInSection_(sec, enriched, signer, viewUrl) {
  if (!sec) return "";
  const txt = sec.getText ? (sec.getText() || "") : "";
  if (!txt) return "";
  Object.keys(enriched).forEach((k) => {
    if (txt.indexOf(`{{${k}}}`) !== -1) {
      const escapedKey = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      sec.replaceText(`\\{\\{${escapedKey}\\}\\}`, String(enriched[k] || "-"));
    }
  });
  if (txt.indexOf("{{Nama Kaprodi}}") !== -1) sec.replaceText("\\{\\{Nama Kaprodi\\}\\}", signer.nama || "-");
  if (txt.indexOf("{{NIP Kaprodi}}") !== -1) sec.replaceText("\\{\\{NIP Kaprodi\\}\\}", signer.nip || "-");
  if (txt.indexOf("{{Link View Surat}}") !== -1) sec.replaceText("\\{\\{Link View Surat\\}\\}", viewUrl || "");
  return txt;
}

function fetchQrBlobForDoc_(viewUrl, nomorAjuan, isPreview) {
  if (typeof UrlFetchApp === "undefined" || !viewUrl) return null;
  if (isPreview) {
    const cKey = "fitk_preview_qr_b64_v1";
    const cached = cacheGetJson_(cKey);
    if (cached && cached.b64) {
      try {
        return Utilities.newBlob(Utilities.base64Decode(cached.b64), "image/png", `QR_${nomorAjuan}.png`);
      } catch (_) {}
    }
  }
  try {
    const qrUrlImg = `https://quickchart.io/qr?size=150&margin=1&text=${encodeURIComponent(viewUrl)}`;
    const respQr = UrlFetchApp.fetch(qrUrlImg, { muteHttpExceptions: true });
    if (respQr.getResponseCode() >= 200 && respQr.getResponseCode() < 300) {
      const blob = respQr.getBlob().setName(`QR_${nomorAjuan}.png`);
      if (isPreview) {
        try {
          cachePutJson_("fitk_preview_qr_b64_v1", { b64: Utilities.base64Encode(blob.getBytes()) }, 21600);
        } catch (_) {}
      }
      return blob;
    }
  } catch (_) {}
  return null;
}

function renderGoogleDocToPdfBlob_(docId, nomorAjuan, letter, enriched, tablesDict, signer, viewUrl, tempFolder, options) {
  const opts = options || {};
  const tplFile = DriveApp.getFileById(docId);
  const copyFile = tplFile.makeCopy(`_TMP_${nomorAjuan}`, tempFolder);
  const copyId = copyFile.getId();
  let htmlPreview = "";
  try {
    const doc = DocumentApp.openById(copyId);
    const body = doc.getBody();
    const bodyText = replacePlaceholdersInSection_(body, enriched, signer, viewUrl);
    try {
      if (doc.getHeader()) replacePlaceholdersInSection_(doc.getHeader(), enriched, signer, viewUrl);
      if (doc.getFooter()) replacePlaceholdersInSection_(doc.getFooter(), enriched, signer, viewUrl);
    } catch (_) {}

    insertTablesIntoDocBody_(body, tablesDict, letter.theme_color_hex || "#0D949E");

    try {
      const qrBlob = fetchQrBlobForDoc_(viewUrl, nomorAjuan, Boolean(opts.isPreview));
      if (qrBlob) {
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
        if (!placedQr && !opts.isPreview) {
          const pQr = body.appendParagraph("");
          const img = pQr.appendInlineImage(qrBlob);
          img.setWidth(85).setHeight(85);
          body.appendParagraph(`Verifikasi Keaslian Surat: ${viewUrl}`).setFontSize(8);
        }
      }
    } catch (_) {}

    doc.saveAndClose();
    const pdfBlob = copyFile.getAs("application/pdf");

    if (opts.withHtmlExport && typeof UrlFetchApp !== "undefined") {
      try {
        const expUrl = `https://docs.google.com/feeds/download/documents/export/Export?id=${copyId}&exportFormat=html`;
        const expResp = UrlFetchApp.fetch(expUrl, {
          headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` },
          muteHttpExceptions: true,
        });
        if (expResp.getResponseCode() >= 200 && expResp.getResponseCode() < 300) {
          htmlPreview = expResp.getContentText();
        }
      } catch (_) {}
    }

    return { pdfBlob, htmlPreview };
  } finally {
    try {
      copyFile.setTrashed(true);
    } catch (_) {}
  }
}

function buildMode2LetterHtml_(nomorAjuan, letter, enriched, tablesDict, signer, viewUrl) {
  const tplCfg = parseJsonSafe_(letter.template_body_json, {});
  const accent = letter.theme_color_hex || "#0D949E";
  const kvRows = [];
  if (tplCfg.kv_keys && tplCfg.kv_keys.length) {
    tplCfg.kv_keys.forEach((pair) => {
      kvRows.push([pair[0], enriched[pair[1]] || "-"]);
    });
  } else {
    Object.keys(enriched).forEach((k) => {
      if (!["Email Aktif", "Nomor Surat", "Nomor Ajuan", "Tanggal Surat", "Bulan", "Tahun", "Nama Kaprodi", "NIP Kaprodi", "TTL", "JENJANG_PRODI", "ALAMAT_LENGKAP", "Link View Surat"].includes(k) && !k.endsWith("__other")) {
        kvRows.push([k, enriched[k]]);
      }
    });
  }

  const kvHtml = kvRows
    .map(([l, v]) => `<tr><td style="width:180px;padding:3px 6px;font-weight:bold;vertical-align:top;">${l}</td><td style="width:12px;vertical-align:top;">:</td><td style="padding:3px 6px;vertical-align:top;">${v || "-"}</td></tr>`)
    .join("");

  const placedInlineTables = {};
  const tableKeys = Object.keys(tablesDict || {});
  const bodyHtml = (tplCfg.body || ["adalah benar civitas Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta."])
    .map((p) => {
      const pTrim = String(p || "").trim();
      const exactKey = tableKeys.find((gn) => {
        const rowsG = tablesDict[gn];
        return rowsG && rowsG.length && new RegExp(`^\\{\\{\\s*${gn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\}\\}$`, "i").test(pTrim);
      });
      if (exactKey) {
        placedInlineTables[exactKey] = true;
        return renderHtmlTableBlock_(exactKey, tablesDict[exactKey], accent, false);
      }
      let outP = renderTemplateVars_(p, enriched);
      tableKeys.forEach((gn) => {
        const rowsG = tablesDict[gn];
        if (!rowsG || !rowsG.length) return;
        const re = new RegExp(`\\{\\{\\s*${gn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\}\\}`, "gi");
        if (re.test(outP)) {
          placedInlineTables[gn] = true;
          outP = outP.replace(re, renderHtmlTableBlock_(gn, rowsG, accent, false));
        }
      });
      return `<p style="line-height:1.6;margin:8px 0;">${outP}</p>`;
    })
    .join("");

  let tablesHtml = "";
  tableKeys.forEach((gname) => {
    const trows = tablesDict[gname];
    if (trows && trows.length && !placedInlineTables[gname]) {
      tablesHtml += renderHtmlTableBlock_(gname, trows, accent, true);
    }
  });

  return `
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
            <div style="font-size:9px;color:#64748b;margin-top:4px;">Verifikasi Daring: ${nomorAjuan}</div>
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
}

function buildLetterPreviewGas_(letter, fields, tableCols, u, body) {
  const valRes = validateAndNormalizeSubmission_(
    letter,
    fields,
    tableCols,
    body.payload || {},
    body.table_rows || {},
    body.files || {},
    []
  );
  if (valRes.error) return { error: valRes.error };

  const cp = valRes.cleanPayload;
  const resolved = resolveProdiAndKaprodi_(cp, u.prodi_id);
  const dtInfo = formatIndoDate_();
  const nimP = String(cp["NIM Mahasiswa"] || cp["NIM"] || u.nim_nip || "0000").trim();
  const nomorAjuanPreview = `${letter.kode}-${safeFsName_(nimP, 14)}-DRAFT`;

  const rawLast = getSetting_("nomor_induk_last", "");
  const curLast = rawLast !== ""
    ? Number(rawLast)
    : sheetAll_(SHEETS.NOMOR_INDUK_SURAT).reduce((mx, r) => Math.max(mx, Number(r.nomor_urut || 0)), 227);
  const digitsCfg = Number(getSetting_("nomor_surat_digits", "0") || 0);
  const nomorUrutFmt = formatNomorUrut_(curLast + 1, digitsCfg);
  const nomorSuratPreview = String(
    letter.nomor_surat_pattern || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}"
  )
    .split("{{NOMOR}}").join(nomorUrutFmt)
    .split("{{BULAN_ROMAWI}}").join(dtInfo.bulanRomawi)
    .split("{{BULAN_ANGKA}}").join(dtInfo.bulan2Digit)
    .split("{{TAHUN}}").join(dtInfo.tahun);

  const pubMasters = buildMastersPublicGas_();
  let signer = { a_n: "a.n. Dekan", jabatan: "", nama: "", nip: "-" };
  if (letter.pejabat_kode === "KAPRODI") {
    signer = {
      a_n: "a.n. Dekan",
      jabatan: `Ketua Program Studi ${resolved.prodiNama || "-"}`,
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

  const enriched = buildEnrichedPayload_(cp, resolved, nomorSuratPreview, nomorAjuanPreview, dtInfo, "");
  const tablesDict = valRes.cleanTables || {};
  const tableKeys = Object.keys(tablesDict);

  const mapDocLine = (rawLine) => {
    let out = String(rawLine || "");
    Object.keys(enriched).forEach((k) => {
      out = out.split(`{{${k}}}`).join(String(enriched[k] || "-"));
    });
    out = out.split("{{Nama Kaprodi}}").join(signer.nama || "-");
    out = out.split("{{NIP Kaprodi}}").join(signer.nip || "-");
    out = out.split("{{Link View Surat}}").join("(Link verifikasi QR terbit otomatis)");
    out = out.replace(/\{\{(QR_CODE|QR Code|QR)\}\}/gi, "[QR Code Verifikasi]");
    return out;
  };

  const docId = extractDriveId_(letter.template_link);
  const tplCfg = parseJsonSafe_(letter.template_body_json, {});

  // Exact 100% Google Docs Template Preview -> rendered directly as PDF + HTML export
  if (docId) {
    try {
      const staging = getStagingFolderFast_();
      const rendered = renderGoogleDocToPdfBlob_(
        docId,
        nomorAjuanPreview,
        letter,
        enriched,
        tablesDict,
        signer,
        "https://surat-mahasiswa-fitk.pages.dev/?preview=1",
        staging,
        { isPreview: true, withHtmlExport: true }
      );
      const pdfB64 = Utilities.base64Encode(rendered.pdfBlob.getBytes());
      const docLines = extractGoogleDocPreviewLines_(docId) || [];
      const blocks = docLines.map((line) => ({ type: "text", text: mapDocLine(line) }));
      return {
        error: null,
        preview: {
          source_kind: "GOOGLE_DOCS",
          title: tplCfg.title || letter.nama_surat,
          nomor_surat_preview: nomorSuratPreview,
          nomor_ajuan_preview: nomorAjuanPreview,
          tanggal_surat: dtInfo.tanggal,
          theme_color_hex: letter.theme_color_hex || "#0D949E",
          pdf_base64: pdfB64,
          html_preview: rendered.htmlPreview || "",
          blocks,
          kv_rows: [],
          signer,
          tembusan: [],
          clean_payload: cp,
          clean_tables: tablesDict,
        },
      };
    } catch (_) {}
  }

  // Fallback Mode 2 exact HTML & PDF Preview
  const htmlDoc = buildMode2LetterHtml_(
    nomorAjuanPreview,
    letter,
    enriched,
    tablesDict,
    signer,
    "https://surat-mahasiswa-fitk.pages.dev/?preview=1"
  );
  let pdfB64 = "";
  try {
    const pdfBlob = Utilities.newBlob(htmlDoc, "text/html", `${nomorAjuanPreview}.html`).getAs("application/pdf");
    pdfB64 = Utilities.base64Encode(pdfBlob.getBytes());
  } catch (_) {}

  const kvRows = [];
  if (tplCfg.kv_keys && tplCfg.kv_keys.length) {
    tplCfg.kv_keys.forEach((pair) => {
      kvRows.push([pair[0], enriched[pair[1]] || "-"]);
    });
  } else {
    Object.keys(cp).forEach((k) => {
      if (k !== "Email Aktif" && !k.endsWith("__other")) {
        kvRows.push([k, enriched[k] || cp[k] || "-"]);
      }
    });
  }

  const introParas = (tplCfg.intro || ["Dekan Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta menerangkan bahwa:"]).map(mapDocLine);
  const blocks = [];
  const placedTables = {};
  (tplCfg.body || ["adalah benar civitas Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta."]).forEach((p) => {
    const matchedTbl = tableKeys.find((gn) =>
      new RegExp(`\\{\\{\\s*${String(gn).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\}\\}`, "i").test(p)
    );
    if (matchedTbl && tablesDict[matchedTbl] && tablesDict[matchedTbl].length) {
      const rem = p.replace(
        new RegExp(`\\{\\{\\s*${String(matchedTbl).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\}\\}`, "gi"),
        ""
      ).trim();
      if (rem) blocks.push({ type: "text", text: mapDocLine(rem) });
      blocks.push({ type: "table", name: matchedTbl, with_heading: false, rows: tablesDict[matchedTbl] });
      placedTables[matchedTbl] = true;
    } else {
      blocks.push({ type: "text", text: mapDocLine(p) });
    }
  });
  tableKeys.forEach((gn) => {
    if (!placedTables[gn] && tablesDict[gn] && tablesDict[gn].length) {
      blocks.push({ type: "table", name: gn, with_heading: true, rows: tablesDict[gn] });
    }
  });

  return {
    error: null,
    preview: {
      source_kind: "BUILDER",
      title: tplCfg.title || letter.nama_surat,
      nomor_surat_preview: nomorSuratPreview,
      nomor_ajuan_preview: nomorAjuanPreview,
      tanggal_surat: dtInfo.tanggal,
      theme_color_hex: letter.theme_color_hex || "#0D949E",
      pdf_base64: pdfB64,
      html_preview: htmlDoc,
      intro: introParas,
      kv_rows: kvRows,
      blocks,
      signer,
      tembusan: tplCfg.tembusan || [],
      clean_payload: cp,
      clean_tables: tablesDict,
    },
  };
}

function generatePdfBlobForLetter_(sub, letter, enriched, tablesDict, signer, viewUrl, targetFolder) {
  const docId = extractDriveId_(letter.template_link);
  const pdfFileName = `${safeFsName_(letter.kode, 16)} - ${safeFsName_(sub.nama_pemohon, 24)} - ${safeFsName_(sub.nomor_ajuan, 28)}.pdf`;

  // Mode 1: Gunakan Google Docs Template resmi jika template_link berisi ID / URL Google Docs
  if (docId) {
    try {
      const rendered = renderGoogleDocToPdfBlob_(
        docId,
        sub.nomor_ajuan,
        letter,
        enriched,
        tablesDict,
        signer,
        viewUrl,
        targetFolder,
        { isPreview: false, withHtmlExport: false }
      );
      const pdfBlob = rendered.pdfBlob.setName(pdfFileName);
      const savedPdf = targetFolder.createFile(pdfBlob);
      try {
        savedPdf.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (_) {}
      return savedPdf;
    } catch (_) {
      // Fallback gracefully ke generator HTML->PDF
    }
  }

  // Mode 2: Render Official HTML-to-PDF dengan tema warna, Kop FITK, QR, TTD & Tabel Kelompok
  const htmlDoc = buildMode2LetterHtml_(sub.nomor_ajuan, letter, enriched, tablesDict, signer, viewUrl);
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
    const enriched = buildEnrichedPayload_(payload, resolved, nomorSuratResmi, sub.nomor_ajuan, dtInfo, viewUrl);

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
