import React, { useEffect, useState } from "react";
import { Check, ExternalLink, FileText, RotateCcw, X } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { StatusBadge } from "../ui/Badge";
import { FieldLabel, Textarea } from "../ui/Input";

function extractGoogleDriveId(f) {
  if (f?.drive_file_id) return String(f.drive_file_id).trim();
  const u = String(f?.drive_url || "");
  const m1 = u.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m1) return m1[1];
  const m2 = u.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  return m2 ? m2[1] : "";
}

function DriveFilePreviewCard({ file }) {
  const driveId = extractGoogleDriveId(file);
  const isImg = /\.(png|jpe?g|gif|webp)$/i.test(file.saved_name || file.original_name || file.drive_url || "");
  const [imgFailed, setImgFailed] = useState(false);

  const openHref = file.drive_url || (driveId ? `https://drive.google.com/file/d/${driveId}/view` : "#");
  const imgSrc = driveId
    ? `https://drive.google.com/thumbnail?id=${driveId}&sz=w1200`
    : file.drive_url;
  const iframeSrc = driveId
    ? `https://drive.google.com/file/d/${driveId}/preview`
    : file.drive_url;

  return (
    <div className="border border-slate-200 rounded-2xl p-3.5 bg-white space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 truncate">
            {file.label || file.field_key}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {file.saved_name || file.original_name || "berkas"} (
            {((file.size_bytes || 0) / 1024).toFixed(1)} KB)
          </div>
        </div>
        <a
          href={openHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-brand-50 text-brand-700 text-xs font-semibold hover:bg-brand-100 shrink-0"
        >
          Buka File <ExternalLink className="w-3 h-3" />
        </a>
      </div>
      {isImg && !imgFailed ? (
        <img
          src={imgSrc}
          alt={file.saved_name || "Lampiran"}
          onError={() => setImgFailed(true)}
          className="w-full max-h-64 object-contain rounded-xl border border-slate-100 bg-slate-50"
        />
      ) : iframeSrc ? (
        <iframe
          src={iframeSrc}
          title={file.saved_name || "Pratinjau Berkas"}
          allow="autoplay"
          className="w-full h-64 rounded-xl border border-slate-100 bg-slate-50"
        />
      ) : (
        <div className="p-4 text-center rounded-xl bg-slate-50 text-xs text-slate-500">
          Pratinjau tidak tersedia, klik <b>Buka File</b> di kanan atas.
        </div>
      )}
    </div>
  );
}

export default function VerifyDetailModal({ submission, onClose, onDone }) {
  const { toast, refreshOutboxCount } = useApp();
  const [catatan, setCatatan] = useState(submission?.catatan || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCatatan(submission?.catatan || "");
  }, [submission?.nomor_ajuan, submission?.catatan]);

  if (!submission) return null;

  const payloadEntries = Object.entries(submission.payload || {}).filter(
    ([k]) => !k.endsWith("__other")
  );
  const tMap = Array.isArray(submission.table_rows)
    ? submission.table_rows.length
      ? { "Tabel Lampiran": submission.table_rows }
      : {}
    : submission.table_rows || {};
  let files = submission.files;
  if (typeof files === "string") {
    try {
      files = JSON.parse(files || "[]");
    } catch (_) {
      files = [];
    }
  }
  if (!Array.isArray(files) && submission.files_json) {
    try {
      files = JSON.parse(submission.files_json || "[]");
    } catch (_) {
      files = [];
    }
  }
  files = Array.isArray(files) ? files : [];

  const handleDecide = async (decision) => {
    setSaving(true);
    try {
      const res = await apiRequest("/api/verifier/decide", {
        method: "POST",
        body: { nomor_ajuan: submission.nomor_ajuan, decision, catatan },
      });
      toast(res.message);
      if (!import.meta.env.VITE_GAS_WEBAPP_URL) {
        refreshOutboxCount().catch(() => {});
      }
      onClose?.();
      onDone?.();
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(submission)}
      onClose={onClose}
      title={`Verifikasi Data Pemohon: ${submission.nomor_ajuan}`}
      subtitle={`${submission.nama_surat} • Lingkup: ${submission.verifier_type}`}
      maxWidth="max-w-4xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Only User Submitted Data */}
        <div className="space-y-4">
          <div className="text-xs font-extrabold uppercase tracking-wider text-brand-700">
            Data Isian Pemohon
          </div>
          <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100">
                {payloadEntries.map(([k, v]) => (
                  <tr key={k} className="hover:bg-slate-50/70">
                    <th className="px-3.5 py-2.5 text-left font-bold text-slate-600 bg-slate-50 w-40">
                      {k}
                    </th>
                    <td className="px-3.5 py-2.5 text-slate-900 font-medium">{v || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {Object.entries(tMap).map(([gname, rows]) =>
            rows && rows.length ? (
              <div key={gname} className="space-y-1.5">
                <div className="text-xs font-bold text-slate-700">{gname}</div>
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-2">No</th>
                        {Object.keys(rows[0]).map((c) => (
                          <th key={c} className="px-2.5 py-2">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r, i) => (
                        <tr key={i}>
                          <td className="px-2.5 py-2 font-bold">{i + 1}</td>
                          {Object.keys(rows[0]).map((c) => (
                            <td key={c} className="px-2.5 py-2">
                              {r[c] || "-"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null
          )}
        </div>

        {/* Right: Uploaded Files */}
        <div className="space-y-4">
          <div className="text-xs font-extrabold uppercase tracking-wider text-brand-700">
            Berkas Unggahan Pemohon
          </div>
          {files.length ? (
            <div className="space-y-3">
              {files.map((f, idx) => (
                <DriveFilePreviewCard key={f.drive_file_id || f.field_key || idx} file={f} />
              ))}
            </div>
          ) : (
            <div className="p-6 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
              <FileText className="w-7 h-7 mx-auto mb-1.5 text-slate-300" />
              Surat ini tidak memiliki lampiran unggahan berkas.
            </div>
          )}
        </div>
      </div>

      {/* Decision Panel */}
      {submission.status_surat === "Menunggu Verifikasi" ? (
        <div className="mt-6 p-4 sm:p-5 rounded-2xl bg-[#f6fbfc] border border-brand-100 space-y-4">
          <FieldLabel label="Catatan Verifikator (Wajib diisi jika Minta Revisi atau Tolak)">
            <Textarea
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Tuliskan catatan perbaikan berkas atau alasan penolakan yang akan dikirim ke email pemohon..."
            />
          </FieldLabel>
          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="success"
              loading={saving}
              onClick={() => handleDecide("Diterima")}
            >
              <Check className="w-4 h-4" /> Terima &amp; Terbitkan Surat + Kirim Email
            </Button>
            <Button
              variant="warning"
              loading={saving}
              onClick={() => handleDecide("Revisi")}
            >
              <RotateCcw className="w-4 h-4" /> Minta Revisi + Kirim Email
            </Button>
            <Button
              variant="danger"
              loading={saving}
              onClick={() => handleDecide("Ditolak")}
            >
              <X className="w-4 h-4" /> Tolak + Kirim Email
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-6 p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <StatusBadge status={submission.status_surat} />
            <span className="font-semibold text-slate-700">
              Nomor Resmi: {submission.nomor_surat_resmi || "-"}
            </span>
          </div>
          {submission.pdf_url && (
            <a
              href={submission.pdf_url}
              target="_blank"
              rel="noreferrer"
              className="text-brand-700 font-bold hover:underline"
            >
              Unduh / Buka PDF ↗
            </a>
          )}
        </div>
      )}
    </Modal>
  );
}
