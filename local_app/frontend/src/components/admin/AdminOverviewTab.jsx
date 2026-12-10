import React, { useEffect, useRef, useState } from "react";
import {
  BookOpenCheck,
  Clock,
  ExternalLink,
  FileCheck2,
  Loader2,
  RefreshCw,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import StatsStrip from "../ui/StatsStrip";
import Button from "../ui/Button";

let _ADMIN_STATS_CACHE = null;

export default function AdminOverviewTab({ onOpenSettings }) {
  const [stats, setStats] = useState(() => _ADMIN_STATS_CACHE);
  const [loading, setLoading] = useState(() => !_ADMIN_STATS_CACHE);
  const inFlightRef = useRef(false);

  const loadStats = async (silent = false) => {
    if (inFlightRef.current && silent) return;
    inFlightRef.current = true;
    if (!silent && !_ADMIN_STATS_CACHE) setLoading(true);
    try {
      const st = await apiRequest("/api/admin/stats", { silent: silent || Boolean(_ADMIN_STATS_CACHE) });
      _ADMIN_STATS_CACHE = st;
      setStats(st);
    } finally {
      inFlightRef.current = false;
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadStats(Boolean(_ADMIN_STATS_CACHE));
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadStats(true);
      }
    }, 20000);
    return () => clearInterval(id);
  }, []);

  if (loading && !stats) {
    return (
      <Card className="py-12 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
        Memuat ringkasan sistem &amp; buku nomor induk...
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <StatsStrip
        items={[
          { icon: BookOpenCheck, value: stats.total_letters, label: "Jenis Surat Aktif" },
          { icon: Clock, value: stats.pending_count, label: "Surat Menunggu Verifikasi" },
          { icon: FileCheck2, value: stats.last_nomor_induk, label: "Nomor Induk Terakhir" },
          { icon: Users, value: stats.total_users, label: "Total Akun Terdaftar" },
        ]}
      />

      {Number(stats.pending_users_count || 0) > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-bold text-amber-900">
            <UserCheck className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Terdapat <b>{stats.pending_users_count}</b> akun pendaftar mahasiswa menunggu verifikasi aktivasi.
            </span>
          </div>
          <span className="text-[11px] font-semibold text-amber-800">
            Buka menu <b>Role &amp; Pengguna</b> atau <b>Verifikator</b> di sidebar untuk memverifikasi.
          </span>
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              Buku Nomor Induk Surat Global (Terakhir)
            </h3>
            <p className="text-xs text-slate-500">
              Nomor Resmi Terakhir: <b className="text-slate-700">{stats.last_nomor_surat_resmi || "-"}</b> •
              Lanjutan berikutnya: <b className="text-brand-700">{stats.next_nomor_surat_preview || "-"}</b>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="xs" onClick={() => loadStats(false)}>
              <RefreshCw className="w-3.5 h-3.5" /> Segarkan
            </Button>
            {onOpenSettings && (
              <Button variant="outline" size="xs" onClick={onOpenSettings}>
                <Settings className="w-3.5 h-3.5" /> Atur / Reset Nomor Induk
              </Button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="px-3.5 py-2.5">No</th>
                <th className="px-3.5 py-2.5">Nomor Resmi</th>
                <th className="px-3.5 py-2.5">Ajuan &amp; Pemohon</th>
                <th className="px-3.5 py-2.5 text-right">File &amp; View Surat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(stats.nomor_induk_list || []).slice(0, 15).map((n, idx) => {
                const pdfHref =
                  n.pdf_url ||
                  (String(n.pdf_rel_path || "").startsWith("http")
                    ? n.pdf_rel_path
                    : n.pdf_rel_path
                    ? `/drive/${encodeURIComponent(n.pdf_rel_path).replace(/%2F/g, "/")}`
                    : "");
                return (
                  <tr key={`${n.nomor_urut}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5 font-extrabold text-brand-700">{n.nomor_urut}</td>
                    <td className="px-3.5 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                      {n.nomor_surat_resmi}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-bold text-slate-900">{n.nama_pemohon}</div>
                      <div className="text-[11px] text-slate-500">
                        {n.nomor_ajuan} • {n.letter_code}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {n.view_url && (
                          <a
                            href={n.view_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold hover:bg-slate-200"
                          >
                            View <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {pdfHref ? (
                          <a
                            href={pdfHref}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 text-brand-700 font-bold hover:bg-brand-100"
                          >
                            PDF Drive <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          !n.view_url && <span className="text-slate-400">-</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
