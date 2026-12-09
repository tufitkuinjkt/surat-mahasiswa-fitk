import React, { useState } from "react";
import { Check, ExternalLink, FileText, RotateCcw, X } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { StatusBadge } from "../ui/Badge";
import { FieldLabel, Textarea } from "../ui/Input";

export default function VerifyDetailModal({ submission, onClose, onDone }) {
  const { toast, refreshOutboxCount } = useApp();
  const [catatan, setCatatan] = useState(submission?.catatan || "");
  const [saving, setSaving] = useState(false);

  if (!submission) return null;

  const payloadEntries = Object.entries(submission.payload || {}).filter(
    ([k]) => !k.endsWith("__other")
  );
  const tMap = Array.isArray(submission.table_rows)
    ? submission.table_rows.length
      ? { "Tabel Lampiran": submission.table_rows }
      : {}
    : submission.table_rows || {};
  const files = submission.files || [];

  const handleDecide = async (decision) => {
    setSaving(true);
    try {
      const res = await apiRequest("/api/verifier/decide", {
        method: "POST",
        body: { nomor_ajuan: submission.nomor_ajuan, decision, catatan },
      });
      toast(res.message);
      await refreshOutboxCount();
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
              {files.map((f, idx) => {
                const isImg = /\.(png|jpe?g|gif|webp)$/i.test(f.saved_name || f.drive_url || "");
                return (
                  <div
                    key={idx}
                    className="border border-slate-200 rounded-2xl p-3.5 bg-white space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {f.label || f.field_key}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {f.saved_name} ({((f.size_bytes || 0) / 1024).toFixed(1)} KB)
                        </div>
                      </div>
                      <a
                        href={f.drive_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-brand-50 text-brand-700 text-xs font-semibold hover:bg-brand-100"
                      >
                        Buka File <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    {isImg ? (
                      <img
                        src={f.drive_url}
                        alt={f.saved_name}
                        className="w-full max-h-56 object-contain rounded-xl border border-slate-100 bg-slate-50"
                      />
                    ) : (
                      <iframe
                        src={f.drive_url}
                        title={f.saved_name}
                        className="w-full h-56 rounded-xl border border-slate-100"
                      />
                    )}
                  </div>
                );
              })}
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
              disabled={saving}
              onClick={() => handleDecide("Diterima")}
            >
              <Check className="w-4 h-4" /> Terima &amp; Terbitkan Surat + Kirim Email
            </Button>
            <Button
              variant="warning"
              disabled={saving}
              onClick={() => handleDecide("Revisi")}
            >
              <RotateCcw className="w-4 h-4" /> Minta Revisi + Kirim Email
            </Button>
            <Button
              variant="danger"
              disabled={saving}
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
