import React, { useEffect, useState } from "react";
import { BookOpenCheck, Clock, FileCheck2, FolderTree, ExternalLink, Users } from "lucide-react";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import StatsStrip from "../ui/StatsStrip";
import Badge from "../ui/Badge";

export default function AdminOverviewTab() {
  const [stats, setStats] = useState(null);
  const [tree, setTree] = useState([]);

  useEffect(() => {
    Promise.all([apiRequest("/api/admin/stats"), apiRequest("/api/admin/drive-tree")]).then(
      ([st, tr]) => {
        setStats(st);
        setTree(tr.tree || []);
      }
    );
  }, []);

  if (!stats) {
    return <Card>Memuat ringkasan sistem &amp; eksplorer penyimpanan...</Card>;
  }

  return (
    <div className="space-y-6">
      <StatsStrip
        items={[
          { icon: BookOpenCheck, value: stats.total_letters, label: "Jenis Surat Aktif" },
          { icon: Clock, value: stats.pending_count, label: "Menunggu Verifikasi" },
          { icon: FileCheck2, value: stats.last_nomor_induk, label: "Nomor Induk Terakhir" },
          { icon: Users, value: stats.total_users, label: "Total Akun Terdaftar" },
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <div className="mb-4">
            <h3 className="text-base font-extrabold text-slate-900">
              Buku Nomor Induk Surat Global (Terakhir)
            </h3>
            <p className="text-xs text-slate-500">
              Nomor urut global anti-tabrakan (LockService) di seluruh 30 jenis persuratan.
            </p>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-3 py-2.5">No</th>
                  <th className="px-3 py-2.5">Nomor Resmi</th>
                  <th className="px-3 py-2.5">Ajuan &amp; Pemohon</th>
                  <th className="px-3 py-2.5 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(stats.nomor_induk_list || []).slice(0, 12).map((n) => (
                  <tr key={n.nomor_urut} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-extrabold text-brand-700">{n.nomor_urut}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                      {n.nomor_surat_resmi}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-slate-900">{n.nama_pemohon}</div>
                      <div className="text-[11px] text-slate-500">
                        {n.nomor_ajuan} • {n.letter_code}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {n.pdf_rel_path ? (
                        <a
                          href={`/drive/${encodeURIComponent(n.pdf_rel_path).replace(/%2F/g, "/")}`}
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

        <Card>
          <div className="mb-4 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
              <FolderTree className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Struktur Folder Besar &amp; Subfolder Drive
              </h3>
              <p className="text-xs text-slate-500">
                Setiap surat terbit otomatis membuat subfolder berisi upload user + PDF hasil generate.
              </p>
            </div>
          </div>

          <div className="max-h-[430px] overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/40">
            {tree.map((f, i) => (
              <div key={i} className="p-3 text-xs space-y-2">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <FolderTree className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                  <span className="break-all">{f.folder}</span>
                </div>
                <div className="pl-5 flex flex-wrap gap-2">
                  {f.files.length ? (
                    f.files.map((fl, j) => (
                      <a key={j} href={fl.url} target="_blank" rel="noreferrer">
                        <Badge tone="teal">
                          {fl.name} ({(fl.size_bytes / 1024).toFixed(1)} KB)
                        </Badge>
                      </a>
                    ))
                  ) : (
                    <span className="text-[11px] text-slate-400">(Folder induk)</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
