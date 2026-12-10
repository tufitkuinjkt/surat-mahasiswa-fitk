import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Plus,
  Search,
  Shield,
  Trash2,
  Upload,
  UserPlus,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import Modal from "../ui/Modal";
import { FieldLabel, Input, Select, Textarea } from "../ui/Input";

export default function AdminRolesUsersTab() {
  const { user: currentUser, masters, toast, refreshOutboxCount, refreshPublicData } = useApp();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [prodiCounts, setProdiCounts] = useState({});
  const [roleCounts, setRoleCounts] = useState({});

  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [searchQ, setSearchQ] = useState("");
  const [filterProdi, setFilterProdi] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Selection for bulk actions
  const [selectedIds, setSelectedIds] = useState([]);

  // Modals
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPwdValue, setResetPwdValue] = useState("fitk2026");
  const [showPwdModal, setShowPwdModal] = useState({ add: false, reset: false });
  const [roleModalOpen, setRoleModalOpen] = useState(false);

  // Excel import state + progress
  const fileInputRef = useRef(null);
  const [importProgress, setImportProgress] = useState(null); // { done, total, inserted, skipped }

  const [newUser, setNewUser] = useState({
    nama_lengkap: "",
    nim_nip: "",
    email: "",
    password: "",
    role_code: "USER",
    prodi_id: "",
    status: "ACTIVE",
  });
  const [newRole, setNewRole] = useState({ role_code: "", role_name: "", description: "" });

  const loadData = async (targetPage = page, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(targetPage),
        page_size: String(pageSize),
        q: searchQ.trim(),
        prodi_id: filterProdi,
        role_code: filterRole,
        status: filterStatus,
      });
      const d = await apiRequest(`/api/admin/users?${qs.toString()}`, { silent });
      setUsers(d.users || []);
      setRoles(d.roles || []);
      setTotalFiltered(Number(d.total ?? (d.users || []).length));
      setTotalAll(Number(d.total_all ?? (d.users || []).length));
      setPendingCount(Number(d.pending_count || 0));
      setProdiCounts(d.prodi_counts || {});
      setRoleCounts(d.role_counts || {});
      if (!silent) setSelectedIds([]);
    } catch (err) {
      if (!silent) toast(err.message, "err");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(page, false);
  }, [page, filterProdi, filterRole, filterStatus]);

  useEffect(() => {
    const id = setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        !saving &&
        !loading &&
        !userModalOpen &&
        !editUser &&
        !resetTarget &&
        !roleModalOpen &&
        !importProgress &&
        selectedIds.length === 0
      ) {
        loadData(page, true);
      }
    }, 25000);
    return () => clearInterval(id);
  }, [page, filterProdi, filterRole, filterStatus, searchQ, saving, loading, userModalOpen, editUser, resetTarget, roleModalOpen, importProgress, selectedIds.length]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (page !== 1) setPage(1);
    else loadData(1);
  };

  const formatProdiLabel = (u) => {
    const parts = [u.jenjang || u.prodi_jenjang, u.nama_prodi].filter(
      (v) => v && String(v).trim() !== "" && String(v).toLowerCase() !== "undefined"
    );
    return parts.length ? parts.join(" - ") : "-";
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest("/api/admin/users", {
        method: "POST",
        body: {
          ...newUser,
          nama_lengkap: String(newUser.nama_lengkap || "").toUpperCase(),
          prodi_id: newUser.prodi_id || null,
        },
      });
      toast(res.message);
      setUserModalOpen(false);
      setNewUser({
        nama_lengkap: "",
        nim_nip: "",
        email: "",
        password: "",
        role_code: "USER",
        prodi_id: "",
        status: "ACTIVE",
      });
      await Promise.all([loadData(1), refreshPublicData(true)]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditUser = async (e) => {
    e.preventDefault();
    if (!editUser) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/admin/users/${editUser.id}`, {
        method: "PUT",
        body: {
          nama_lengkap: String(editUser.nama_lengkap || "").toUpperCase(),
          nim_nip: editUser.nim_nip || "",
          email: editUser.email || "",
          role_code: editUser.role_code || "USER",
          prodi_id: editUser.prodi_id || null,
          status: editUser.status || "ACTIVE",
        },
      });
      toast(res.message);
      setEditUser(null);
      await Promise.all([loadData(page), refreshPublicData(true)]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleResetPwdSubmit = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/admin/users/${resetTarget.id}/reset-password`, {
        method: "POST",
        body: { new_password: resetPwdValue || "fitk2026" },
      });
      toast(res.message);
      setResetTarget(null);
      await refreshOutboxCount();
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Hapus permanen akun ${u.nama_lengkap} (${u.email})?`)) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/admin/users/${u.id}`, { method: "DELETE" });
      toast(res.message);
      await Promise.all([loadData(page), refreshPublicData(true)]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickVerify = async (u) => {
    setSaving(true);
    try {
      const res = await apiRequest("/api/verifier/users/decide", {
        method: "POST",
        body: { user_id: u.id, decision: "APPROVE" },
      });
      toast(res.message);
      await Promise.all([loadData(page), refreshOutboxCount(), refreshPublicData(true)]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAction = async (action) => {
    if (!selectedIds.length) return;
    let body = { action, user_ids: selectedIds };
    if (action === "DELETE") {
      if (!window.confirm(`Hapus ${selectedIds.length} akun terpilih secara permanen?`)) return;
    } else if (action === "RESET_PASSWORD") {
      const pwd = window.prompt(
        `Masukkan password baru untuk ${selectedIds.length} akun terpilih:`,
        "fitk2026"
      );
      if (!pwd) return;
      body.new_password = pwd;
    }
    setSaving(true);
    try {
      const res = await apiRequest("/api/admin/users/bulk-action", { method: "POST", body });
      toast(res.message);
      await Promise.all([loadData(page), refreshPublicData(true)]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest("/api/admin/roles", { method: "POST", body: newRole });
      toast(res.message);
      setRoleModalOpen(false);
      setNewRole({ role_code: "", role_name: "", description: "" });
      await loadData(page);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  // Download Excel Template with 2 Sheets (IMPORT_PENGGUNA + REFERENSI_PRODI_ROLE)
  const handleDownloadTemplate = async () => {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const sampleRows = [
      {
        "Nama Lengkap": "CONTOH MAHASISWA FITK",
        "NIM / NIP": "11230183000001",
        Email: "contoh.mahasiswa@mhs.uinjkt.ac.id",
        Role: "USER",
        Prodi: "PGMI",
        Password: "password123",
        Status: "ACTIVE",
      },
      {
        "Nama Lengkap": "CONTOH DOSEN VERIFIKATOR",
        "NIM / NIP": "198501012015031002",
        Email: "contoh.dosen@uinjkt.ac.id",
        Role: "DOSEN",
        Prodi: "PAI",
        Password: "dosenfitk2026",
        Status: "ACTIVE",
      },
    ];
    const wsImport = XLSX.utils.json_to_sheet(sampleRows);
    wsImport["!cols"] = [
      { wch: 30 },
      { wch: 22 },
      { wch: 34 },
      { wch: 18 },
      { wch: 20 },
      { wch: 18 },
      { wch: 12 },
    ];
    XLSX.utils.book_append_sheet(wb, wsImport, "IMPORT_PENGGUNA");

    const refRows = (masters.prodi || []).map((p) => ({
      "ID Prodi": p.id,
      "Kode / Singkatan Prodi": p.singkatan || p.nama_prodi,
      Jenjang: p.jenjang,
      "Nama Program Studi": p.nama_prodi,
      "Role Valid": "USER | DOSEN | VERIFIER_PRODI | VERIFIER_AKADEMIK",
      "Status Valid": "ACTIVE | PENDING",
    }));
    const wsRef = XLSX.utils.json_to_sheet(refRows);
    wsRef["!cols"] = [{ wch: 10 }, { wch: 22 }, { wch: 10 }, { wch: 40 }, { wch: 48 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsRef, "REFERENSI_PRODI_ROLE");

    XLSX.writeFile(wb, "Template_Upload_Pengguna_FITK.xlsx");
    toast("Template Excel pengguna berhasil diunduh.");
  };

  // Excel Upload & Chunked Batch Trigger (Supports up to 4,000+ rows cleanly)
  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheetName = wb.SheetNames.includes("IMPORT_PENGGUNA")
        ? "IMPORT_PENGGUNA"
        : wb.SheetNames[0];
      const rawJson = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "" });
      const normalized = rawJson
        .map((r) => ({
          nama_lengkap: String(r["Nama Lengkap"] || r.nama_lengkap || "").trim().toUpperCase(),
          nim_nip: String(r["NIM / NIP"] || r["NIM/NIP"] || r.nim_nip || "").trim(),
          email: String(r.Email || r.email || "").trim().toLowerCase(),
          role_code: String(r.Role || r.role_code || "USER").trim().toUpperCase(),
          prodi_kode: String(r.Prodi || r.prodi || r.prodi_kode || r.prodi_id || "").trim(),
          password: String(r.Password || r.password || "fitk2026").trim() || "fitk2026",
          status: String(r.Status || r.status || "ACTIVE").trim().toUpperCase(),
        }))
        .filter((r) => r.nama_lengkap && r.email);

      if (!normalized.length) {
        toast("File Excel kosong atau kolom Nama Lengkap / Email belum sesuai template.", "err");
        return;
      }

      const CHUNK = 400;
      let totalIns = 0;
      let totalSkip = 0;
      setImportProgress({ done: 0, total: normalized.length, inserted: 0, skipped: 0 });
      for (let i = 0; i < normalized.length; i += CHUNK) {
        const chunk = normalized.slice(i, i + CHUNK);
        const res = await apiRequest("/api/admin/users/bulk-import", {
          method: "POST",
          body: { rows: chunk },
        });
        totalIns += Number(res.inserted || 0);
        totalSkip += Number(res.skipped || 0);
        setImportProgress({
          done: Math.min(normalized.length, i + chunk.length),
          total: normalized.length,
          inserted: totalIns,
          skipped: totalSkip,
        });
      }
      toast(`Import selesai: ${totalIns} akun berhasil masuk, ${totalSkip} duplikat/dilewati.`);
      await Promise.all([loadData(1), refreshPublicData(true)]);
    } catch (err) {
      toast(`Gagal membaca/mengimpor Excel: ${err.message}`, "err");
    } finally {
      setTimeout(() => setImportProgress(null), 2500);
    }
  };

  const toggleSelectAll = () => {
    const selectableIds = users.filter((u) => u.id !== currentUser?.id).map((u) => u.id);
    if (selectableIds.length && selectableIds.every((id) => selectedIds.includes(id))) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableIds);
    }
  };

  const toggleRow = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const prodiListWithCounts = (masters.prodi || []).filter(
    (p) => Number(prodiCounts[String(p.id)] || 0) > 0
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Users Table */}
        <Card className="xl:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Manajemen Pengguna &amp; Akun ({totalAll.toLocaleString("id-ID")} Akun)
              </h3>
              <p className="text-xs text-slate-500">
                Kapasitas tinggi hingga 4.000+ mahasiswa, filter jurusan, import Excel &amp; verifikasi akun.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
                <Download className="w-3.5 h-3.5" /> Template Excel
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={Boolean(importProgress)}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" /> Upload Excel
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleExcelUpload}
              />
              <Button size="sm" onClick={() => setUserModalOpen(true)}>
                <UserPlus className="w-4 h-4" /> Tambah User
              </Button>
            </div>
          </div>

          {importProgress && (
            <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 space-y-2 text-xs">
              <div className="flex items-center justify-between font-bold text-brand-900">
                <span className="inline-flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-brand-600" />
                  Mengimpor Excel ke Database: {importProgress.done} / {importProgress.total} baris
                </span>
                <span>{Math.round((importProgress.done / importProgress.total) * 100)}%</span>
              </div>
              <div className="w-full h-2 rounded-xl bg-white overflow-hidden">
                <div
                  className="h-full bg-brand-600 transition-all"
                  style={{ width: `${Math.round((importProgress.done / importProgress.total) * 100)}%` }}
                />
              </div>
              <div className="text-[11px] text-brand-800">
                Berhasil masuk: <b>{importProgress.inserted}</b> • Duplikat/dilewati:{" "}
                <b>{importProgress.skipped}</b>
              </div>
            </div>
          )}

          {/* Jurusan / Prodi Filter Pills */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Filter Berdasarkan Jurusan / Program Studi
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setFilterProdi("");
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  filterProdi === ""
                    ? "bg-brand-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-brand-50 hover:text-brand-700"
                }`}
              >
                Semua Jurusan ({totalAll})
              </button>
              {(prodiListWithCounts.length ? prodiListWithCounts : masters.prodi || []).map((p) => {
                const cnt = Number(prodiCounts[String(p.id)] || 0);
                const active = String(filterProdi) === String(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setFilterProdi(String(p.id));
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                      active
                        ? "bg-brand-600 text-white shadow-sm"
                        : "bg-slate-50 border border-slate-200 text-slate-700 hover:border-brand-300 hover:text-brand-700"
                    }`}
                  >
                    {p.singkatan || p.nama_prodi} ({cnt})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search & Secondary Filters */}
          <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-5 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Cari Nama, NIM/NIP, atau Email..."
                className="pl-8 text-xs"
              />
            </div>
            <div className="sm:col-span-3">
              <Select
                value={filterRole}
                onChange={(e) => {
                  setFilterRole(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Semua Role</option>
                {roles.map((r) => (
                  <option key={r.role_code} value={r.role_code}>
                    {r.role_code} ({roleCounts[r.role_code] || 0})
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Select
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Status ({pendingCount} pending)</option>
                <option value="PENDING">PENDING ({pendingCount})</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" variant="outline" size="sm" className="w-full" loading={loading}>
                Cari
              </Button>
            </div>
          </form>

          {/* Bulk Selection Actions Bar */}
          {selectedIds.length > 0 && (
            <div className="p-3 rounded-xl bg-navy-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold">{selectedIds.length} akun dipilih</span>
              <div className="flex flex-wrap gap-2">
                <Button size="xs" variant="success" loading={saving} onClick={() => handleBulkAction("VERIFY")}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verifikasi
                </Button>
                <Button size="xs" variant="secondary" loading={saving} onClick={() => handleBulkAction("RESET_PASSWORD")}>
                  <KeyRound className="w-3.5 h-3.5" /> Reset Password
                </Button>
                <Button size="xs" variant="danger" loading={saving} onClick={() => handleBulkAction("DELETE")}>
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </Button>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-3 py-2.5 w-8">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua baris di halaman ini"
                      checked={
                        users.some((u) => u.id !== currentUser?.id) &&
                        users
                          .filter((u) => u.id !== currentUser?.id)
                          .every((u) => selectedIds.includes(u.id))
                      }
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className="px-3 py-2.5">Nama, NIM/NIP &amp; Email</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Prodi Binaan</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      <div className="inline-flex items-center gap-2 font-semibold">
                        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                        Memuat data pengguna...
                      </div>
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      Tidak ada pengguna sesuai filter.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          disabled={u.id === currentUser?.id}
                          checked={selectedIds.includes(u.id)}
                          onChange={() => toggleRow(u.id)}
                          aria-label={`Pilih ${u.nama_lengkap}`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-slate-900">{u.nama_lengkap}</div>
                        <div className="text-[11px] text-slate-500">
                          {u.nim_nip || "-"} • {u.email}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={u.role_code === "DOSEN" ? "navy" : "teal"}>{u.role_code}</Badge>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{formatProdiLabel(u)}</td>
                      <td className="px-3 py-3">
                        <Badge
                          tone={
                            u.status === "ACTIVE"
                              ? "green"
                              : u.status === "PENDING"
                              ? "amber"
                              : "rose"
                          }
                        >
                          {u.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          {u.status === "PENDING" && (
                            <Button
                              variant="success"
                              size="xs"
                              loading={saving}
                              onClick={() => handleQuickVerify(u)}
                              title="Verifikasi & Aktifkan Akun"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Verifikasi
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() =>
                              setEditUser({
                                id: u.id,
                                nama_lengkap: u.nama_lengkap || "",
                                nim_nip: u.nim_nip || "",
                                email: u.email || "",
                                role_code: u.role_code || "USER",
                                prodi_id: u.prodi_id || "",
                                status: u.status || "ACTIVE",
                              })
                            }
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPwdValue("fitk2026");
                            }}
                          >
                            <KeyRound className="w-3 h-3" /> Reset
                          </Button>
                          {u.id !== currentUser?.id && (
                            <Button
                              variant="danger"
                              size="xs"
                              onClick={() => handleDeleteUser(u)}
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
            <span>
              Menampilkan {users.length} dari {totalFiltered.toLocaleString("id-ID")} hasil (Halaman{" "}
              {page} dari {totalPages})
            </span>
            <div className="flex gap-1.5">
              <Button
                variant="outline"
                size="xs"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="xs"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </Card>

        {/* Roles Table */}
        <Card>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-brand-600" />
              <h3 className="text-base font-extrabold text-slate-900">Role RBAC</h3>
            </div>
            <Button variant="secondary" size="xs" onClick={() => setRoleModalOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Tambah Role
            </Button>
          </div>
          <div className="space-y-2.5">
            {roles.map((r) => (
              <div key={r.id || r.role_code} className="p-3 rounded-xl border border-slate-200 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-brand-700">{r.role_code}</span>
                  <span className="text-xs font-semibold text-slate-800">{r.role_name}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">{r.description}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Modal Add User */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title="Tambah Akun Pengguna Baru"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <FieldLabel label="Nama Lengkap (Otomatis Kapital)" required>
              <Input
                value={newUser.nama_lengkap}
                onChange={(e) =>
                  setNewUser((p) => ({ ...p, nama_lengkap: e.target.value.toUpperCase() }))
                }
                required
              />
            </FieldLabel>
            <FieldLabel label="NIM / NIP">
              <Input
                value={newUser.nim_nip}
                onChange={(e) => setNewUser((p) => ({ ...p, nim_nip: e.target.value.trim() }))}
              />
            </FieldLabel>
            <FieldLabel label="Email" required>
              <Input
                type="email"
                value={newUser.email}
                onChange={(e) => setNewUser((p) => ({ ...p, email: e.target.value }))}
                required
              />
            </FieldLabel>
            <FieldLabel label="Password Awal" required>
              <div className="relative">
                <Input
                  type={showPwdModal.add ? "text" : "password"}
                  value={newUser.password}
                  placeholder="fitk2026"
                  onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPwdModal((p) => ({ ...p, add: !p.add }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPwdModal.add ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </FieldLabel>
            <FieldLabel
              label="Role Akses"
              hint={
                newUser.role_code === "DOSEN"
                  ? "Role Dosen hanya memiliki akses Verifikator."
                  : undefined
              }
            >
              <Select
                value={newUser.role_code}
                onChange={(e) => setNewUser((p) => ({ ...p, role_code: e.target.value }))}
              >
                {roles.map((r) => (
                  <option key={r.role_code} value={r.role_code}>
                    {r.role_name} ({r.role_code})
                  </option>
                ))}
              </Select>
            </FieldLabel>
            <FieldLabel label="Program Studi">
              <Select
                value={newUser.prodi_id}
                onChange={(e) => setNewUser((p) => ({ ...p, prodi_id: e.target.value }))}
              >
                <option value="">-- Umum / Semua --</option>
                {(masters.prodi || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {[p.jenjang, p.nama_prodi].filter(Boolean).join(" - ")}
                  </option>
                ))}
              </Select>
            </FieldLabel>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setUserModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              {saving ? "Menyimpan..." : "Simpan Pengguna"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Edit User */}
      <Modal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title="Edit Data Pengguna"
        maxWidth="max-w-xl"
      >
        {editUser && (
          <form onSubmit={handleSaveEditUser} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <FieldLabel label="Nama Lengkap (Otomatis Kapital)" required>
                <Input
                  value={editUser.nama_lengkap}
                  onChange={(e) =>
                    setEditUser((p) => ({ ...p, nama_lengkap: e.target.value.toUpperCase() }))
                  }
                  required
                />
              </FieldLabel>
              <FieldLabel label="NIM / NIP">
                <Input
                  value={editUser.nim_nip}
                  onChange={(e) => setEditUser((p) => ({ ...p, nim_nip: e.target.value }))}
                />
              </FieldLabel>
              <FieldLabel label="Email" required>
                <Input
                  type="email"
                  value={editUser.email}
                  onChange={(e) => setEditUser((p) => ({ ...p, email: e.target.value }))}
                  required
                />
              </FieldLabel>
              <FieldLabel label="Status Akun">
                <Select
                  value={editUser.status}
                  onChange={(e) => setEditUser((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="ACTIVE">ACTIVE (Aktif)</option>
                  <option value="PENDING">PENDING (Menunggu Verifikasi)</option>
                  <option value="INACTIVE">INACTIVE (Nonaktif)</option>
                </Select>
              </FieldLabel>
              <FieldLabel
                label="Role Akses"
                hint={
                  editUser.role_code === "DOSEN"
                    ? "Role Dosen hanya berperan sebagai Verifikator."
                    : undefined
                }
              >
                <Select
                  value={editUser.role_code}
                  onChange={(e) => setEditUser((p) => ({ ...p, role_code: e.target.value }))}
                >
                  {roles.map((r) => (
                    <option key={r.role_code} value={r.role_code}>
                      {r.role_name} ({r.role_code})
                    </option>
                  ))}
                </Select>
              </FieldLabel>
              <FieldLabel label="Program Studi Binaan">
                <Select
                  value={editUser.prodi_id}
                  onChange={(e) => setEditUser((p) => ({ ...p, prodi_id: e.target.value }))}
                >
                  <option value="">-- Umum / Semua --</option>
                  {(masters.prodi || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {[p.jenjang, p.nama_prodi].filter(Boolean).join(" - ")}
                    </option>
                  ))}
                </Select>
              </FieldLabel>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditUser(null)}>
                Batal
              </Button>
              <Button type="submit" loading={saving}>
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Reset Password */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset Password Pengguna"
        subtitle={resetTarget ? `${resetTarget.nama_lengkap} (${resetTarget.email})` : ""}
        maxWidth="max-w-md"
      >
        {resetTarget && (
          <form onSubmit={handleResetPwdSubmit} className="space-y-4">
            <FieldLabel label="Password Baru" required>
              <div className="relative">
                <Input
                  type={showPwdModal.reset ? "text" : "password"}
                  minLength={6}
                  value={resetPwdValue}
                  onChange={(e) => setResetPwdValue(e.target.value)}
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPwdModal((p) => ({ ...p, reset: !p.reset }))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPwdModal.reset ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </FieldLabel>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setResetTarget(null)}>
                Batal
              </Button>
              <Button type="submit" loading={saving}>
                {saving ? "Mereset..." : "Reset Password"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Add Role */}
      <Modal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title="Tambah Role RBAC Baru"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <FieldLabel label="Kode Role (Tanpa Spasi)" required>
            <Input
              placeholder="VERIFIER_KEUANGAN"
              value={newRole.role_code}
              onChange={(e) => setNewRole((p) => ({ ...p, role_code: e.target.value }))}
              required
            />
          </FieldLabel>
          <FieldLabel label="Nama Role" required>
            <Input
              placeholder="Verifikator Bagian Keuangan"
              value={newRole.role_name}
              onChange={(e) => setNewRole((p) => ({ ...p, role_name: e.target.value }))}
              required
            />
          </FieldLabel>
          <FieldLabel label="Deskripsi Hak Akses">
            <Textarea
              value={newRole.description}
              onChange={(e) => setNewRole((p) => ({ ...p, description: e.target.value }))}
            />
          </FieldLabel>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRoleModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              {saving ? "Menyimpan..." : "Simpan Role"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
