import React from "react";
import { AlertTriangle, CheckCircle2, Download, Printer, ShieldAlert } from "lucide-react";
import Button from "../ui/Button";
import { formatDateIndoDisplay } from "../../lib/api";

export default function OfficialLetterView({ surat, onBack }) {
  if (!surat) return null;

  const isValid = surat.validity_status === "VALID";
  const isExpired = surat.validity_status === "EXPIRED";
  const payload = surat.payload || {};

  const kvKeys = Object.entries(payload).filter(
    ([k]) => !["Email Aktif"].includes(k) && !k.endsWith("__other")
  );
  const tableEntries = Object.entries(surat.tables || {});

  const pillBadge = isValid ? (
    <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 text-xs font-extrabold tracking-wide uppercase">
      <CheckCircle2 className="w-3.5 h-3.5" /> TERVERIFIKASI
    </span>
  ) : isExpired ? (
    <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs font-extrabold tracking-wide uppercase">
      <AlertTriangle className="w-3.5 h-3.5" /> KEDALUWARSA
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-extrabold tracking-wide uppercase">
      <ShieldAlert className="w-3.5 h-3.5" /> BELUM TERBIT / TIDAK SAH
    </span>
  );

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-soft px-6 sm:px-8 py-8 space-y-6 text-slate-900">
        {/* Top Centered Verification Header */}
        <div className="text-center space-y-3">
          <div>{pillBadge}</div>
          <h1 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight text-slate-900">
            {surat.nama_surat}
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
            <span>Nomor Ajuan:</span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-dashed border-emerald-400 font-mono font-bold text-emerald-700">
              {surat.nomor_ajuan}
            </span>
          </div>
          {surat.nomor_surat_resmi && (
            <div className="text-xs font-semibold text-slate-500">
              Nomor Surat Resmi: <b className="text-slate-800">{surat.nomor_surat_resmi}</b> •{" "}
              {formatDateIndoDisplay(surat.tanggal_surat) || "-"}
            </div>
          )}
        </div>

        {/* Key-Value Ringkas Detail Table */}
        <div className="border-t border-slate-100 divide-y divide-slate-100">
          {kvKeys.map(([k, v]) => (
            <div
              key={k}
              className="py-3 flex items-start justify-between gap-4 text-xs sm:text-sm"
            >
              <span className="text-slate-500 font-medium shrink-0">{k}</span>
              <span className="font-bold text-slate-900 text-right break-words">
                {v ? formatDateIndoDisplay(v) : "-"}
              </span>
            </div>
          ))}
          {surat.expiry_date && (
            <div className="py-3 flex items-start justify-between gap-4 text-xs sm:text-sm">
              <span className="text-slate-500 font-medium shrink-0">Berlaku Hingga</span>
              <span className="font-bold text-slate-900 text-right">{surat.expiry_date}</span>
            </div>
          )}
        </div>

        {/* Dynamic Group Attachment Tables (if any) */}
        {tableEntries.map(([gName, rows]) =>
          rows && rows.length ? (
            <div key={gName} className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                {gName}
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="px-3 py-2">No</th>
                      {Object.keys(rows[0]).map((col) => (
                        <th key={col} className="px-3 py-2">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r, rIdx) => (
                      <tr key={rIdx}>
                        <td className="px-3 py-2 font-semibold">{rIdx + 1}</td>
                        {Object.keys(rows[0]).map((col) => (
                          <td key={col} className="px-3 py-2">
                            {r[col] ? formatDateIndoDisplay(r[col]) : "-"}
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

        {/* Verification Narrative Callout (Tanpa TTD & Tanpa QR) */}
        <div
          className={`rounded-xl border border-l-4 p-4 text-xs sm:text-sm leading-relaxed ${
            isValid
              ? "bg-sky-50/75 border-sky-200 border-l-sky-600 text-slate-700"
              : isExpired
              ? "bg-amber-50/75 border-amber-200 border-l-amber-500 text-amber-900"
              : "bg-rose-50/75 border-rose-200 border-l-rose-600 text-rose-900"
          }`}
        >
          {isValid ? (
            <>
              <b>{surat.nama_surat}</b> atas nama <b>{surat.nama_pemohon}</b> (NIM{" "}
              <b>{surat.nim_pemohon || "-"}</b>), Program Studi{" "}
              <b>{surat.prodi_nama || "-"}</b>, telah <b>DIVERIFIKASI</b> dan <b>DITERIMA</b>{" "}
              secara resmi dalam sistem Persuratan Digital Fakultas Ilmu Tarbiyah dan Keguruan UIN
              Syarif Hidayatullah Jakarta dengan Nomor Surat{" "}
              <b>{surat.nomor_surat_resmi || "-"}</b> serta telah disahkan oleh pejabat yang
              berwenang. Dokumen ini sah dan terdaftar dengan nomor ajuan{" "}
              <b>{surat.nomor_ajuan}</b>.
            </>
          ) : isExpired ? (
            <>
              Dokumen <b>{surat.nama_surat}</b> (Nomor Ajuan <b>{surat.nomor_ajuan}</b>) pernah
              diterbitkan pada {surat.tanggal_surat || "-"}, namun masa berlakunya telah berakhir
              pada <b>{surat.expiry_date}</b>.
            </>
          ) : (
            <>
              Dokumen dengan Nomor Ajuan <b>{surat.nomor_ajuan}</b> saat ini belum berstatus sah /
              terbit atau tanda tangan digital tidak sesuai.
            </>
          )}
        </div>

        {/* Full-Width CTA Actions */}
        <div className="no-print space-y-2.5 pt-1">
          {surat.pdf_url && (
            <a href={surat.pdf_url} target="_blank" rel="noreferrer" className="block">
              <Button className="w-full" size="md">
                <Download className="w-4 h-4" />
                Unduh Dokumen Resmi (PDF)
              </Button>
            </a>
          )}
          <Button
            variant="outline"
            className="w-full"
            size="md"
            onClick={() => window.print()}
          >
            <Printer className="w-4 h-4 text-brand-600" />
            Cetak Halaman Verifikasi
          </Button>
          {onBack && (
            <Button variant="ghost" className="w-full" size="sm" onClick={onBack}>
              Kembali ke Halaman Tracking
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
