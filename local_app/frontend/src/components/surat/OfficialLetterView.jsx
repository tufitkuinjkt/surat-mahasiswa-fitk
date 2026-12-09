import React from "react";
import { AlertTriangle, CheckCircle2, Download, Printer, ShieldAlert } from "lucide-react";
import Button from "../ui/Button";

export default function OfficialLetterView({ surat, onBack }) {
  if (!surat) return null;

  const isValid = surat.validity_status === "VALID";
  const isExpired = surat.validity_status === "EXPIRED";
  const accent = surat.theme_color_hex || "#0d949e";
  const payload = surat.payload || {};

  const introArr = [
    "Dekan Fakultas Ilmu Tarbiyah dan Keguruan UIN Syarif Hidayatullah Jakarta menerangkan bahwa:",
  ];
  const kvKeys = Object.entries(payload).filter(
    ([k]) => !["Email Aktif"].includes(k) && !k.endsWith("__other")
  );
  const tableEntries = Object.entries(surat.tables || {});

  let ttdImg = "";
  if (surat.signature_mode === "TTD_STEMPEL" && surat.signer?.ttd_asset) {
    ttdImg = `/images/${surat.signer.ttd_asset}`;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* Status Banner (non-printable) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-card">
        <div className="flex items-start gap-3">
          {isValid ? (
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          ) : isExpired ? (
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
          )}
          <div>
            <div className="text-sm font-extrabold text-slate-900">
              {isValid
                ? "DOKUMEN SAH & TERVERIFIKASI DIGITAL"
                : isExpired
                ? "DOKUMEN TELAH KEDALUWARSA"
                : "DOKUMEN TIDAK VALID / BELUM TERBIT"}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Nomor Resmi:{" "}
              <span className="font-bold text-slate-800">{surat.nomor_surat_resmi || "-"}</span> •
              Tanggal Terbit: {surat.tanggal_surat || "-"}
              {surat.expiry_date ? ` • Berlaku s.d. ${surat.expiry_date}` : ""}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <Button variant="outline" size="sm" onClick={onBack}>
              Kembali
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" />
            Cetak
          </Button>
          {surat.pdf_url && (
            <a href={surat.pdf_url} target="_blank" rel="noreferrer">
              <Button size="sm">
                <Download className="w-3.5 h-3.5" />
                Unduh PDF
              </Button>
            </a>
          )}
        </div>
      </div>

      {/* Letter Paper Sheet */}
      <div className="relative bg-white border border-slate-200 rounded-2xl shadow-soft px-6 sm:px-12 py-8 sm:py-11 overflow-hidden text-slate-900">
        {/* Top / Kop */}
        <div className="pb-3 mb-6" style={{ borderBottom: `3px solid ${accent}` }}>
          <img
            src="/images/kop_header.png"
            alt="Kop FITK"
            className="w-full max-h-28 object-contain"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        </div>

        <div className="text-center mb-6">
          <h2 className="text-lg sm:text-xl font-extrabold uppercase tracking-wide underline">
            {surat.nama_surat}
          </h2>
          <p className="text-sm font-semibold text-slate-700 mt-1">
            Nomor: {surat.nomor_surat_resmi || "-"}
          </p>
        </div>

        {introArr.map((p, idx) => (
          <p key={idx} className="text-sm leading-relaxed mb-3">
            {p}
          </p>
        ))}

        {/* Identity Table */}
        <div className="overflow-x-auto my-4">
          <table className="w-full text-sm">
            <tbody>
              {kvKeys.map(([k, v]) => (
                <tr key={k}>
                  <td className="py-1 pr-3 font-semibold text-slate-700 w-48 align-top">{k}</td>
                  <td className="py-1 px-2 text-slate-600 w-4 align-top">:</td>
                  <td className="py-1 font-medium text-slate-900">{v || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Dynamic Group Attachment Tables */}
        {tableEntries.map(([gName, rows]) =>
          rows && rows.length ? (
            <div key={gName} className="mt-5 mb-5">
              <div className="text-sm font-bold text-slate-800 mb-2">{gName}</div>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead style={{ backgroundColor: accent }} className="text-white">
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
                      <tr key={rIdx} className="odd:bg-white even:bg-slate-50/70">
                        <td className="px-3 py-2 font-semibold">{rIdx + 1}</td>
                        {Object.keys(rows[0]).map((col) => (
                          <td key={col} className="px-3 py-2">
                            {r[col] || "-"}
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

        <p className="text-sm leading-relaxed mt-4">
          Demikian surat ini diterbitkan secara elektronik oleh Fakultas Ilmu Tarbiyah dan
          Keguruan UIN Syarif Hidayatullah Jakarta untuk dipergunakan sebagaimana mestinya.
        </p>

        {/* QR & Signature Footer */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
          <div className="flex flex-col items-start gap-2">
            <div
              className="p-2 bg-white border border-slate-200 rounded-xl inline-block"
              dangerouslySetInnerHTML={{ __html: surat.qr_svg || "" }}
            />
            <span className="text-[11px] font-medium text-slate-500">
              Pindai QR untuk validasi daring keaslian surat
            </span>
          </div>

          <div className="sm:pl-8 text-sm">
            <div className="text-slate-700">Jakarta, {surat.tanggal_surat || "-"}</div>
            <div className="text-slate-700">{surat.signer?.a_n || "a.n. Dekan"}</div>
            <div className="text-slate-700 font-medium">{surat.signer?.jabatan || ""}</div>
            {ttdImg ? (
              <img
                src={ttdImg}
                alt="Tanda Tangan"
                className="h-20 my-2 object-contain"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            ) : (
              <div className="my-3 text-xs italic text-brand-700 bg-brand-50 border border-brand-100 rounded-lg px-2.5 py-1.5 inline-block">
                [Ditandatangani secara Elektronik]
              </div>
            )}
            <div className="font-bold underline text-slate-900">{surat.signer?.nama || "-"}</div>
            <div className="text-xs text-slate-600">NIP. {surat.signer?.nip || "-"}</div>
          </div>
        </div>

        <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
          <img
            src="/images/footer_badges.png"
            alt="Badges FITK"
            className="h-7 object-contain"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <span className="text-[11px] text-slate-400">Ajuan ID: {surat.nomor_ajuan}</span>
        </div>

        {surat.accent_style === "RIBBON" && (
          <div
            className="mt-4 sm:mt-0 sm:absolute sm:bottom-0 sm:right-0 text-white px-5 py-2.5 text-[10px] font-bold tracking-wide text-right rounded-xl sm:rounded-none sm:rounded-tl-2xl"
            style={{ backgroundColor: accent }}
          >
            <div>FAKULTAS ILMU TARBIYAH DAN KEGURUAN</div>
            <div className="font-normal opacity-90">UIN SYARIF HIDAYATULLAH JAKARTA</div>
          </div>
        )}
      </div>
    </div>
  );
}
