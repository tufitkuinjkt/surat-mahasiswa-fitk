import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpenCheck,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import StatsStrip from "../ui/StatsStrip";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import { FieldLabel, Input, Select } from "../ui/Input";

let _ADMIN_STATS_CACHE = null;

export default function AdminOverviewTab({ onOpenSettings }) {
  const { letters, toast } = useApp();
  const [stats, setStats] = useState(() => _ADMIN_STATS_CACHE);
  const [loading, setLoading] = useState(() => !_ADMIN_STATS_CACHE);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportFilter, setExportFilter] = useState({
    start_date: "",
    end_date: "",
    letter_code: "ALL",
    include_unissued: false,
  });
  const inFlightRef = useRef(false);

  const letterTypeOptions = useMemo(() => {
    const map = new Map();
    (letters || []).forEach((l) => {
      if (l?.kode) map.set(String(l.kode).toUpperCase(), l.nama_surat || l.kode);
    });
    (stats?.nomor_induk_list || []).forEach((n) => {
      const kc = String(n?.letter_code || "").trim().toUpperCase();
      if (kc && !map.has(kc)) map.set(kc, n.jenis_surat || kc);
    });
    return [...map.entries()]
      .map(([kode, nama]) => ({ kode, nama }))
      .sort((a, b) => a.nama.localeCompare(b.nama, "id", { sensitivity: "base" }));
  }, [letters, stats?.nomor_induk_list]);

  const handleExportExcel = async (e) => {
    e.preventDefault();
    if (
      exportFilter.start_date &&
      exportFilter.end_date &&
      exportFilter.start_date > exportFilter.end_date
    ) {
      toast("Tanggal awal tidak boleh lebih besar dari tanggal akhir.", "err");
      return;
    }
    setExporting(true);
    try {
      const qs = new URLSearchParams();
      if (exportFilter.start_date) qs.set("start_date", exportFilter.start_date);
      if (exportFilter.end_date) qs.set("end_date", exportFilter.end_date);
      if (exportFilter.letter_code && exportFilter.letter_code !== "ALL") {
        qs.set("letter_code", exportFilter.letter_code);
      }
      if (exportFilter.include_unissued) qs.set("include_unissued", "1");

      const res = await apiRequest(`/api/admin/export-surat?${qs.toString()}`);
      const rows = res?.rows || [];
      if (!rows.length) {
        toast("Tidak ada data surat sesuai filter tanggal atau jenis surat yang dipilih.", "warn");
        return;
      }

      const XLSX = await import("xlsx");
      const sheetRows = rows.map((r) => ({
        "Nomor urut": r.nomor_urut ?? "-",
        "Nomor Surat": r.nomor_surat_resmi || "-",
        "Nomor Ajuan": r.nomor_ajuan || "-",
        Letter_Code: r.letter_code || "-",
        Jenis_Surat: r.jenis_surat || "-",
        "Judul Surat": r.judul_surat || "-",
        Status: r.status || "-",
        "Link PDF Surat": r.pdf_url || "-",
      }));

      const ws = XLSX.utils.json_to_sheet(sheetRows);
      ws["!cols"] = [
        { wch: 12 }, // Nomor urut
        { wch: 28 }, // Nomor Surat
        { wch: 26 }, // Nomor Ajuan
        { wch: 15 }, // Letter_Code
        { wch: 30 }, // Jenis_Surat
        { wch: 36 }, // Judul Surat
        { wch: 18 }, // Status
        { wch: 52 }, // Link PDF Surat
      ];
      // Add clickable hyperlinks on Link PDF Surat column (col index 7 = column H)
      rows.forEach((r, idx) => {
        const link = String(r.pdf_url || "").trim();
        if (/^https?:\/\//i.test(link)) {
          const cellRef = XLSX.utils.encode_cell({ r: idx + 1, c: 7 });
          if (ws[cellRef]) ws[cellRef].l = { Target: link };
        }
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Data_Surat_FITK");
      const codeTag =
        exportFilter.letter_code && exportFilter.letter_code !== "ALL"
          ? exportFilter.letter_code
          : "SEMUA";
      const dateTag =
        exportFilter.start_date || exportFilter.end_date
          ? `${exportFilter.start_date || "AWAL"}_sd_${exportFilter.end_date || "AKHIR"}`
          : new Date().toISOString().slice(0, 10);
      const fname = `Data_Surat_FITK_${codeTag}_${dateTag}.xlsx`;
      XLSX.writeFile(wb, fname);
      toast(`Berhasil mengekspor ${rows.length} data surat ke ${fname}`);
      setExportOpen(false);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setExporting(false);
    }
  };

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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="xs"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => setExportOpen(true)}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
            </Button>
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

      <Modal
        open={exportOpen}
        onClose={() => !exporting && setExportOpen(false)}
        title="Export Data Surat ke Excel (.xlsx)"
        subtitle="Filter berdasarkan rentang tanggal dan/atau jenis surat sebelum mengunduh."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleExportExcel} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FieldLabel label="Tanggal Awal" hint="Kosongkan untuk semua tanggal awal">
              <Input
                type="date"
                value={exportFilter.start_date}
                onChange={(e) => setExportFilter((p) => ({ ...p, start_date: e.target.value }))}
              />
            </FieldLabel>
            <FieldLabel label="Tanggal Akhir" hint="Kosongkan hingga tanggal terbaru">
              <Input
                type="date"
                value={exportFilter.end_date}
                onChange={(e) => setExportFilter((p) => ({ ...p, end_date: e.target.value }))}
              />
            </FieldLabel>
          </div>

          <FieldLabel label="Filter Jenis Surat">
            <Select
              value={exportFilter.letter_code}
              onChange={(e) => setExportFilter((p) => ({ ...p, letter_code: e.target.value }))}
            >
              <option value="ALL">Semua Jenis Surat</option>
              {letterTypeOptions.map((lt) => (
                <option key={lt.kode} value={lt.kode}>
                  [{lt.kode}] {lt.nama}
                </option>
              ))}
            </Select>
          </FieldLabel>

          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={exportFilter.include_unissued}
              onChange={(e) =>
                setExportFilter((p) => ({ ...p, include_unissued: e.target.checked }))
              }
              className="accent-brand-600"
            />
            <span>Sertakan juga pengajuan yang belum terbit (Menunggu Verifikasi / Revisi / Ditolak)</span>
          </label>

          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 space-y-1">
            <div className="font-extrabold">Kolom yang muncul di Excel:</div>
            <div className="font-medium leading-relaxed">
              Nomor urut • Nomor Surat • Nomor Ajuan • Letter_Code • Jenis_Surat • Judul Surat • Status • Link PDF Surat
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={exporting}
              onClick={() => setExportOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              loading={exporting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Download className="w-4 h-4" />
              {exporting ? "Menyiapkan Excel..." : "Download Excel (.xlsx)"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
