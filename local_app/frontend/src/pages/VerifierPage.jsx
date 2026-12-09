import React, { useEffect, useState } from "react";
import { UserCheck, Eye } from "lucide-react";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Badge, { StatusBadge } from "../components/ui/Badge";
import { FadeUp } from "../components/ui/Motion";
import VerifyDetailModal from "../components/surat/VerifyDetailModal";

export default function VerifierPage({ embedded = false }) {
  const { user, toast } = useApp();
  const [queue, setQueue] = useState([]);
  const [filter, setFilter] = useState("Menunggu Verifikasi");
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const d = await apiRequest("/api/verifier/queue");
      setQueue(d.queue || []);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
  }, []);

  const counts = {
    "Menunggu Verifikasi": queue.filter((x) => x.status_surat === "Menunggu Verifikasi").length,
    "Silahkan Revisi": queue.filter((x) => x.status_surat === "Silahkan Revisi").length,
    Ditolak: queue.filter((x) => x.status_surat === "Ditolak").length,
    "Surat Terbit": queue.filter((x) => x.status_surat === "Surat Terbit").length,
    Semua: queue.length,
  };

  const filtered = filter === "Semua" ? queue : queue.filter((x) => x.status_surat === filter);

  const scopeDesc =
    user?.role_code === "VERIFIER_AKADEMIK"
      ? "Verifikator Tim Akademik FITK (Surat Fakultas)"
      : user?.role_code === "VERIFIER_PRODI"
      ? `Verifikator Program Studi: ${user.nama_prodi || "Prodi Binaan"}`
      : "Superadmin — Seluruh Antrean Verifikasi (Akademik & Semua Prodi)";

  const content = (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Laman Verifikasi Surat</h2>
            <p className="text-xs text-slate-500">
              Scope Aktif: <b className="text-slate-700">{scopeDesc}</b> • Menyajikan data isian &amp; lampiran pemohon untuk diverifikasi.
            </p>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 pb-3 mb-5 border-b border-slate-100">
        {Object.entries(counts).map(([k, cnt]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              filter === k
                ? "bg-brand-600 text-white shadow-sm"
                : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-700"
            }`}
          >
            {k} ({cnt})
          </button>
        ))}
      </div>

      {/* Queue Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
            <tr>
              <th className="px-4 py-3">Nomor Ajuan</th>
              <th className="px-4 py-3">Pemohon &amp; Prodi</th>
              <th className="px-4 py-3">Jenis Surat</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  Memuat antrean verifikasi...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  Tidak ada data pengajuan pada status ini.
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-extrabold text-slate-900">{s.nomor_ajuan}</div>
                    <div className="text-[11px] text-slate-400">{s.created_at}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900">{s.nama_pemohon}</div>
                    <div className="text-[11px] text-slate-500">
                      NIM: {s.nim_pemohon} • {s.prodi_nama}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{s.nama_surat}</div>
                    <Badge tone="slate" className="mt-1">
                      {s.verifier_type}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 space-y-1">
                    <StatusBadge status={s.status_surat} />
                    {s.nomor_surat_resmi && (
                      <div className="text-[11px] font-semibold text-slate-500">
                        {s.nomor_surat_resmi}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="xs" onClick={() => setSelected(s)}>
                      <Eye className="w-3.5 h-3.5" />
                      {s.status_surat === "Menunggu Verifikasi"
                        ? "Periksa & Verifikasi"
                        : "Lihat Detail"}
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <VerifyDetailModal
        submission={selected}
        onClose={() => setSelected(null)}
        onDone={loadQueue}
      />
    </Card>
  );

  if (embedded) return content;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <FadeUp>{content}</FadeUp>
    </div>
  );
}
