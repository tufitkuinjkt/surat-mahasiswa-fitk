import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpenCheck,
  Clock,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Filter,
  Loader2,
  RefreshCw,
  RotateCcw,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import StatsStrip from "../ui/StatsStrip";
import Button from "../ui/Button";
import { FieldLabel, Input, Select } from "../ui/Input";

let _ADMIN_STATS_CACHE = null;

export default function AdminOverviewTab({ onOpenSettings }) {
  const { letters, toast } = useApp();
  const [stats, setStats] = useState(() => _ADMIN_STATS_CACHE);
  const [loading, setLoading] = useState(() => !_ADMIN_STATS_CACHE);
  const [exporting, setExporting] = useState(false);
  const [filter, setFilter] = useState({
    start_date: "",
    end_date: "",
    letter_code: "ALL",
    include_unissued: false,
  });
  const [filteredRows, setFilteredRows] = useState(null);
  const [filtering, setFiltering] = useState(false);
  const inFlightRef = useRef(false);

  const hasActiveFilter = Boolean(
    filter.start_date ||
      filter.end_date ||
      (filter.letter_code && filter.letter_code !== "ALL") ||
      filter.include_unissued
  );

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

  const buildFilterQs = () => {
    const qs = new URLSearchParams();
    if (filter.start_date) qs.set("start_date", filter.start_date);
    if (filter.end_date) qs.set("end_date", filter.end_date);
    if (filter.letter_code && filter.letter_code !== "ALL") {
      qs.set("letter_code", filter.letter_code);
    }
    if (filter.include_unissued) qs.set("include_unissued", "1");
    return qs.toString();
  };

  // Fetch live filtered preview rows whenever filter controls change
  useEffect(() => {
    if (!hasActiveFilter) {
      setFilteredRows(null);
      return;
    }
    if (filter.start_date && filter.end_date && filter.start_date > filter.end_date) {
      return;
    }
    let cancelled = false;
    setFiltering(true);
    (async () => {
      try {
        const res = await apiRequest(`/api/admin/export-surat?${buildFilterQs()}`, { silent: true });
        if (!cancelled) setFilteredRows(res?.rows || []);
      } catch (_) {
        if (!cancelled) setFilteredRows([]);
      } finally {
        if (!cancelled) setFiltering(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [filter.start_date, filter.end_date, filter.letter_code, filter.include_unissued, hasActiveFilter]);

  const handleExportExcel = async () => {
    if (filter.start_date && filter.end_date && filter.start_date > filter.end_date) {
      toast("Tanggal awal tidak boleh lebih besar dari tanggal akhir.", "err");
      return;
    }
    setExporting(true);
    try {
      const qsStr = hasActiveFilter ? buildFilterQs() : "";
      const rows =
        hasActiveFilter && Array.isArray(filteredRows) && !filtering
          ? filteredRows
          : (await apiRequest(qsStr ? `/api/admin/export-surat?${qsStr}` : "/api/admin/export-surat"))?.rows || [];

      if (!rows.length) {
        toast("Tidak ada data surat sesuai filter yang dipilih.", "warn");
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
        hasActiveFilter && filter.letter_code && filter.letter_code !== "ALL"
          ? filter.letter_code
          : "SEMUA";
      const dateTag =
        hasActiveFilter && (filter.start_date || filter.end_date)
          ? `${filter.start_date || "AWAL"}_sd_${filter.end_date || "AKHIR"}`
          : new Date().toISOString().slice(0, 10);
      const fname = `Data_Surat_FITK_${codeTag}_${dateTag}.xlsx`;
      XLSX.writeFile(wb, fname);
      toast(`Berhasil mengekspor ${rows.length} data surat ke ${fname}`);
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

  const displayedRows = hasActiveFilter
    ? filteredRows || []
    : (stats.nomor_induk_list || []).slice(0, 15);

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
              loading={exporting}
              disabled={exporting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={handleExportExcel}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exporting
                ? "Mengekspor..."
                : hasActiveFilter
                ? `Export Excel (${displayedRows.length} Data)`
                : "Export Excel (Semua)"}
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

        {/* Separate Filter Bar (filters preview & Excel export when used) */}
        <div className="mb-4 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700">
              <Filter className="w-3.5 h-3.5 text-brand-600" />
              <span>Filter Data Surat (Opsional — kosongkan untuk ekspor semua data)</span>
            </div>
            {hasActiveFilter && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  setFilter({
                    start_date: "",
                    end_date: "",
                    letter_code: "ALL",
                    include_unissued: false,
                  })
                }
              >
                <RotateCcw className="w-3 h-3" /> Reset Filter
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-3">
              <FieldLabel label="Tanggal Awal">
                <Input
                  type="date"
                  value={filter.start_date}
                  onChange={(e) => setFilter((p) => ({ ...p, start_date: e.target.value }))}
                />
              </FieldLabel>
            </div>
            <div className="lg:col-span-3">
              <FieldLabel label="Tanggal Akhir">
                <Input
                  type="date"
                  value={filter.end_date}
                  onChange={(e) => setFilter((p) => ({ ...p, end_date: e.target.value }))}
                />
              </FieldLabel>
            </div>
            <div className="lg:col-span-4">
              <FieldLabel label="Jenis Surat">
                <Select
                  value={filter.letter_code}
                  onChange={(e) => setFilter((p) => ({ ...p, letter_code: e.target.value }))}
                >
                  <option value="ALL">Semua Jenis Surat</option>
                  {letterTypeOptions.map((lt) => (
                    <option key={lt.kode} value={lt.kode}>
                      [{lt.kode}] {lt.nama}
                    </option>
                  ))}
                </Select>
              </FieldLabel>
            </div>
            <div className="lg:col-span-2">
              <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold text-slate-700 cursor-pointer h-[42px]">
                <input
                  type="checkbox"
                  checked={filter.include_unissued}
                  onChange={(e) =>
                    setFilter((p) => ({ ...p, include_unissued: e.target.checked }))
                  }
                  className="accent-brand-600 shrink-0"
                />
                <span className="leading-tight">Termasuk belum terbit</span>
              </label>
            </div>
          </div>

          {hasActiveFilter && (
            <div className="text-[11px] font-semibold text-brand-700 flex items-center gap-1.5">
              {filtering ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyaring data surat...</span>
                </>
              ) : (
                <span>
                  Menampilkan <b>{displayedRows.length}</b> data surat sesuai filter — klik <b>Export Excel</b> di atas untuk mengunduh hasil filter ini.
                </span>
              )}
            </div>
          )}
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="px-3.5 py-2.5">No</th>
                <th className="px-3.5 py-2.5">Nomor Resmi</th>
                <th className="px-3.5 py-2.5">Ajuan &amp; Pemohon / Judul</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5 text-right">File &amp; View Surat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    {hasActiveFilter
                      ? "Tidak ada data surat sesuai filter tanggal atau jenis surat tersebut."
                      : "Belum ada data nomor induk surat."}
                  </td>
                </tr>
              ) : (
                displayedRows.map((n, idx) => {
                  const pdfHref =
                    n.pdf_url && n.pdf_url !== "-"
                      ? n.pdf_url
                      : String(n.pdf_rel_path || "").startsWith("http")
                      ? n.pdf_rel_path
                      : n.pdf_rel_path
                      ? `/drive/${encodeURIComponent(n.pdf_rel_path).replace(/%2F/g, "/")}`
                      : "";
                  return (
                    <tr key={`${n.nomor_urut}-${n.nomor_ajuan}-${idx}`} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5 font-extrabold text-brand-700">{n.nomor_urut}</td>
                      <td className="px-3.5 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                        {n.nomor_surat_resmi}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-bold text-slate-900">
                          {n.nama_pemohon || n.judul_surat || "-"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {n.nomor_ajuan} • {n.letter_code}
                          {n.issued_at ? ` • ${String(n.issued_at).slice(0, 10)}` : ""}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className="inline-flex px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          {n.status || "Surat Terbit"}
                        </span>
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
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
