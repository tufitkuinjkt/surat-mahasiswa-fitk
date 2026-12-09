import React from "react";

const TONES = {
  teal: "bg-brand-50 text-brand-700 border-brand-200",
  green: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
  blue: "bg-sky-50 text-sky-700 border-sky-200",
  violet: "bg-violet-50 text-violet-700 border-violet-200",
  slate: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function Badge({ children, tone = "slate", className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold border rounded-xl ${
        TONES[tone] || TONES.slate
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }) {
  const s = String(status || "");
  if (["Surat Terbit", "Diterima", "ACTIVE", "Aktif"].includes(s)) {
    return <Badge tone="green">{s}</Badge>;
  }
  if (["Menunggu Verifikasi", "Menunggu Verifikasi Prodi", "Silahkan Revisi", "Revisi"].includes(s)) {
    return <Badge tone="amber">{s}</Badge>;
  }
  if (["Ditolak", "INACTIVE", "EXPIRED", "INVALID_SIGNATURE"].includes(s)) {
    return <Badge tone="rose">{s}</Badge>;
  }
  return <Badge tone="teal">{s || "-"}</Badge>;
}
