import React, { useEffect, useState } from "react";
import {
  BookOpenCheck,
  Clock,
  ExternalLink,
  FileCheck2,
  Loader2,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import StatsStrip from "../ui/StatsStrip";
import Button from "../ui/Button";

export default function AdminOverviewTab({ onOpenSettings }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest("/api/admin/stats")
      .then((st) => setStats(st))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !stats) {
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
              Terdapat <b>{stats.pending_users_count}</b> akun pendaftar mahasiswa menunggu verifikasi aktifasi.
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
              Nomor urut global anti-tabrakan (LockService) di seluruh jenis persuratan.
            </p>
          </div>
          {onOpenSettings && (
            <Button variant="outline" size="xs" onClick={onOpenSettings}>
              <Settings className="w-3.5 h-3.5" /> Atur / Reset Nomor Induk
            </Button>
          )}
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="px-3.5 py-2.5">No</th>
                <th className="px-3.5 py-2.5">Nomor Resmi</th>
                <th className="px-3.5 py-2.5">Ajuan &amp; Pemohon</th>
                <th className="px-3.5 py-2.5 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(stats.nomor_induk_list || []).slice(0, 15).map((n, idx) => (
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
                    {n.pdf_rel_path || n.pdf_url ? (
                      <a
                        href={
                          n.pdf_url ||
                          `/drive/${encodeURIComponent(n.pdf_rel_path).replace(/%2F/g, "/")}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 text-brand-700 font-bold hover:bg-brand-100"
                      >
                        PDF <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
