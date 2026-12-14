import React, { useState } from "react";
import { Database, Edit3, Plus, RefreshCw, Search, Trash2, Upload, X } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest, invalidateBootstrapCache, setBootstrapCached } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import Modal from "../ui/Modal";
import { FieldLabel, Input, Select } from "../ui/Input";

export default function AdminCustomDbTab() {
  const { masters, setMasters, setLetters, refreshPublicData, toast } = useApp();
  const [subTab, setSubTab] = useState("prodi");
  const [wilQuery, setWilQuery] = useState("");
  const [wilRes, setWilRes] = useState(null);
  const [dosenSearch, setDosenSearch] = useState("");
  const [syncing, setSyncing] = useState(false);

  const [newMasterOpen, setNewMasterOpen] = useState(false);
  const [newMaster, setNewMaster] = useState({ master_code: "", master_name: "", columns: "Nama,Keterangan" });

  const [itemModal, setItemModal] = useState({ open: false, master: null, editId: null, values: {} });
  const [simpleModal, setSimpleModal] = useState({ open: false, kind: "", data: {}, editId: null });
  const [saving, setSaving] = useState(false);

  const customList = Object.values(masters.custom_masters || {}).filter((x) => !x.is_system);

  const subTabs = [
    ["prodi", `Master Prodi (${(masters.prodi || []).length})`],
    ["kaprodi", `Master Kaprodi (${(masters.kaprodi || []).length})`],
    ["pejabat", `Master Pejabat (${(masters.pejabat || []).length})`],
    ["dosen", `Master Dosen (${(masters.dosen || []).length})`],
    ["wilayah", "Master Wilayah (83.762)"],
    ["custom", `Custom Master Builder (${customList.length})`],
  ];

  const handleHardRefresh = async () => {
    setSyncing(true);
    try {
      invalidateBootstrapCache();
      const res = await apiRequest("/api/admin/sync-sheets", { method: "POST" });
      if (res?.bootstrap) {
        const { letters: bLetters = [], settings: _s, ...bMasters } = res.bootstrap;
        setMasters(bMasters);
        setLetters(bLetters);
        setBootstrapCached(res.bootstrap);
      } else {
        await refreshPublicData(true);
      }
      toast(res.message || "Refresh keras selesai! Data terbaru dari Google Sheet dimuat.");
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSyncing(false);
    }
  };

  const handleWilayahSearch = async (e) => {
    e?.preventDefault();
    const d = await apiRequest(`/api/masters/wilayah/search?q=${encodeURIComponent(wilQuery)}`);
    setWilRes(d);
  };

  const handleCreateCustomMaster = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest("/api/admin/custom-masters", {
        method: "POST",
        body: {
          master_code: newMaster.master_code,
          master_name: newMaster.master_name,
          columns: newMaster.columns
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
        },
      });
      toast(res.message);
      setNewMasterOpen(false);
      setNewMaster({ master_code: "", master_name: "", columns: "Nama,Keterangan" });
      await refreshPublicData(true);
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleDeleteCustomMaster = async (cm) => {
    if (!window.confirm(`Hapus Custom Master "${cm.name}" beserta seluruh datanya?`)) return;
    try {
      const res = await apiRequest(`/api/admin/custom-masters/${cm.id}`, { method: "DELETE" });
      toast(res.message || "Custom Master dihapus.");
      await refreshPublicData(true);
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleAddOrEditItem = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (itemModal.editId) {
        await apiRequest(`/api/admin/custom-masters/items/${itemModal.editId}`, {
          method: "PUT",
          body: { data: itemModal.values },
        });
        toast("Item master berhasil diperbarui.");
      } else {
        await apiRequest(`/api/admin/custom-masters/${itemModal.master.id}/items`, {
          method: "POST",
          body: { data: itemModal.values },
        });
        toast("Item master berhasil ditambahkan.");
      }
      setItemModal({ open: false, master: null, editId: null, values: {} });
      await refreshPublicData(true);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (itemId) => {
    if (!window.confirm("Hapus item ini?")) return;
    try {
      await apiRequest(`/api/admin/custom-masters/items/${itemId}`, { method: "DELETE" });
      toast("Item dihapus.");
      await refreshPublicData(true);
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleSaveSimpleMaster = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const isEdit = Boolean(simpleModal.editId);
      const url = isEdit
        ? `/api/admin/master/${simpleModal.kind}/${simpleModal.editId}`
        : `/api/admin/master/${simpleModal.kind}`;
      await apiRequest(url, {
        method: isEdit ? "PUT" : "POST",
        body: simpleModal.data,
      });
      toast("Data master berhasil disimpan.");
      setSimpleModal({ open: false, kind: "", data: {}, editId: null });
      await refreshPublicData(true);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMasterRow = async (kind, id, labelText) => {
    if (!window.confirm(`Hapus data ${kind.toUpperCase()} "${labelText}"?`)) return;
    try {
      await apiRequest(`/api/admin/master/${kind}/${id}`, { method: "DELETE" });
      toast(`Data ${kind} berhasil dihapus.`);
      await refreshPublicData(true);
    } catch (err) {
      toast(err.message, "err");
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 mb-5">
        <div className="flex flex-wrap gap-2">
          {subTabs.map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                subTab === k
                  ? "bg-brand-600 text-white shadow-sm"
                  : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-700"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" loading={syncing} onClick={handleHardRefresh}>
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Menyinkronkan Sheet..." : "Refresh Keras (Sync Google Sheet)"}
        </Button>
      </div>

      {subTab === "prodi" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-slate-900">Master Program Studi</h3>
            <Button
              size="sm"
              onClick={() =>
                setSimpleModal({
                  open: true,
                  kind: "prodi",
                  editId: null,
                  data: { jenjang: "S1", nama_prodi: "", singkatan: "", kaprodi_id: "", status: "Aktif" },
                })
              }
            >
              <Plus className="w-4 h-4" /> Tambah Prodi
            </Button>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5">Jenjang</th>
                  <th className="px-3.5 py-2.5">Program Studi</th>
                  <th className="px-3.5 py-2.5">Singkatan</th>
                  <th className="px-3.5 py-2.5">ID Kaprodi</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(masters.prodi || []).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5 font-extrabold text-brand-700">{p.jenjang}</td>
                    <td className="px-3.5 py-2.5 font-semibold">{p.nama_lengkap_upper}</td>
                    <td className="px-3.5 py-2.5">{p.singkatan}</td>
                    <td className="px-3.5 py-2.5">{p.kaprodi_id || "-"}</td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            setSimpleModal({
                              open: true,
                              kind: "prodi",
                              editId: p.id,
                              data: {
                                jenjang: p.jenjang || "S1",
                                nama_prodi: p.nama_prodi || "",
                                singkatan: p.singkatan || "",
                                kaprodi_id: p.kaprodi_id || "",
                                status: p.status || "Aktif",
                              },
                            })
                          }
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </Button>
                        <Button
                          variant="danger"
                          size="xs"
                          onClick={() => handleDeleteMasterRow("prodi", p.id, p.nama_lengkap_upper)}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "kaprodi" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-slate-900">Master Ketua Program Studi</h3>
            <Button
              size="sm"
              onClick={() =>
                setSimpleModal({
                  open: true,
                  kind: "kaprodi",
                  editId: null,
                  data: { nama_kaprodi: "", nip_nrp: "", tugas_tambahan: "", email: "", status: "Aktif" },
                })
              }
            >
              <Plus className="w-4 h-4" /> Tambah Kaprodi
            </Button>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5">Nama Kaprodi</th>
                  <th className="px-3.5 py-2.5">NIP / NRP</th>
                  <th className="px-3.5 py-2.5">Tugas Tambahan</th>
                  <th className="px-3.5 py-2.5">Email</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(masters.kaprodi || []).map((k) => (
                  <tr key={k.id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5 font-bold">{k.nama_kaprodi}</td>
                    <td className="px-3.5 py-2.5">{k.nip_nrp}</td>
                    <td className="px-3.5 py-2.5">{k.tugas_tambahan}</td>
                    <td className="px-3.5 py-2.5">{k.email}</td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            setSimpleModal({
                              open: true,
                              kind: "kaprodi",
                              editId: k.id,
                              data: {
                                nama_kaprodi: k.nama_kaprodi || "",
                                nip_nrp: k.nip_nrp || "",
                                tugas_tambahan: k.tugas_tambahan || "",
                                email: k.email || "",
                                status: k.status || "Aktif",
                              },
                            })
                          }
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </Button>
                        <Button
                          variant="danger"
                          size="xs"
                          onClick={() => handleDeleteMasterRow("kaprodi", k.id, k.nama_kaprodi)}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "pejabat" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Master Pejabat Penandatangan &amp; TTD ({(masters.pejabat || []).length})
              </h3>
              <p className="text-xs text-slate-500">
                Kelola daftar pejabat penandatangan surat beserta unggahan/aset tanda tangannya, atau tambah manual.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() =>
                setSimpleModal({
                  open: true,
                  kind: "pejabat",
                  editId: null,
                  data: {
                    kode: "",
                    a_n: "a.n. Dekan",
                    jabatan: "",
                    nama_pejabat: "",
                    nip: "",
                    pangkat_gol: "",
                    ttd_asset: "",
                    ttd_base64: "",
                  },
                })
              }
            >
              <Plus className="w-4 h-4" /> Tambah Pejabat
            </Button>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5">Kode</th>
                  <th className="px-3.5 py-2.5">Jabatan &amp; a.n.</th>
                  <th className="px-3.5 py-2.5">Nama Pejabat &amp; NIP</th>
                  <th className="px-3.5 py-2.5">Tanda Tangan</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(masters.pejabat || []).map((pj) => {
                  const ttdSrc = !pj.ttd_asset
                    ? ""
                    : pj.ttd_asset.startsWith("http") || pj.ttd_asset.startsWith("data:")
                    ? pj.ttd_asset
                    : `/images/${pj.ttd_asset}`;
                  return (
                    <tr key={pj.id || pj.kode} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5">
                        <Badge tone="teal">{pj.kode}</Badge>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-800">{pj.jabatan}</div>
                        <div className="text-[11px] text-slate-500">{pj.a_n || "-"}</div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-bold text-slate-900">{pj.nama_pejabat}</div>
                        <div className="text-[11px] text-slate-500">
                          NIP. {pj.nip || "-"} {pj.pangkat_gol ? `• ${pj.pangkat_gol}` : ""}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        {ttdSrc ? (
                          <div className="inline-flex items-center gap-2">
                            <img
                              src={ttdSrc}
                              alt={`TTD ${pj.nama_pejabat}`}
                              className="h-10 max-w-[110px] object-contain border border-slate-200 rounded-lg bg-white p-1"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                            <span className="text-[10px] text-slate-400 truncate max-w-[100px]">
                              {pj.ttd_asset}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">Belum ada TTD</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() =>
                              setSimpleModal({
                                open: true,
                                kind: "pejabat",
                                editId: pj.id,
                                data: { ...pj, ttd_base64: "" },
                              })
                            }
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </Button>
                          <Button
                            variant="danger"
                            size="xs"
                            onClick={() => handleDeleteMasterRow("pejabat", pj.id, pj.nama_pejabat)}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "dosen" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-slate-900">
              Master Dosen ({(masters.dosen || []).length} Data)
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-56">
                <Input
                  placeholder="Cari nama dosen..."
                  value={dosenSearch}
                  onChange={(e) => setDosenSearch(e.target.value)}
                />
              </div>
              <Button
                size="sm"
                onClick={() =>
                  setSimpleModal({
                    open: true,
                    kind: "dosen",
                    editId: null,
                    data: { nama_pegawai: "", status: "Aktif", kategori: "PNS", jenis_kepegawaian: "Dosen FITK" },
                  })
                }
              >
                <Plus className="w-4 h-4" /> Tambah Dosen
              </Button>
            </div>
          </div>
          <div className="max-h-96 overflow-y-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-3.5 py-2.5">Nama Pegawai &amp; Gelar</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5">Kategori</th>
                  <th className="px-3.5 py-2.5">Kepegawaian</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(masters.dosen || [])
                  .filter((d) => !dosenSearch.trim() || String(d.nama_pegawai || "").toLowerCase().includes(dosenSearch.trim().toLowerCase()))
                  .map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5 font-bold">{d.nama_pegawai}</td>
                      <td className="px-3.5 py-2.5">{d.status}</td>
                      <td className="px-3.5 py-2.5">{d.kategori}</td>
                      <td className="px-3.5 py-2.5">{d.jenis_kepegawaian}</td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() =>
                              setSimpleModal({
                                open: true,
                                kind: "dosen",
                                editId: d.id,
                                data: {
                                  nama_pegawai: d.nama_pegawai || "",
                                  status: d.status || "Aktif",
                                  kategori: d.kategori || "PNS",
                                  jenis_kepegawaian: d.jenis_kepegawaian || "Dosen FITK",
                                },
                              })
                            }
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </Button>
                          <Button
                            variant="danger"
                            size="xs"
                            onClick={() => handleDeleteMasterRow("dosen", d.id, d.nama_pegawai)}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "wilayah" && (
        <div className="space-y-4">
          <h3 className="text-base font-extrabold text-slate-900">
            Master Wilayah Indonesia (83.762 Baris Terindeks)
          </h3>
          <form onSubmit={handleWilayahSearch} className="flex flex-wrap gap-2.5">
            <Input
              className="flex-1 min-w-[240px]"
              placeholder="Cari Provinsi / Kabupaten / Kecamatan / Kelurahan (mis. Ciputat)..."
              value={wilQuery}
              onChange={(e) => setWilQuery(e.target.value)}
            />
            <Button type="submit">
              <Search className="w-4 h-4" /> Cari Wilayah
            </Button>
          </form>
          {wilRes && (
            <div className="space-y-2">
              <div className="text-xs text-slate-500">
                Ditemukan {wilRes.total} baris (menampilkan 25 pertama).
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2.5">Provinsi</th>
                      <th className="px-3.5 py-2.5">Kabupaten / Kota</th>
                      <th className="px-3.5 py-2.5">Kecamatan</th>
                      <th className="px-3.5 py-2.5">Kelurahan / Desa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(wilRes.rows || []).map((r, i) => (
                      <tr key={i}>
                        <td className="px-3.5 py-2">{r.nama_prov}</td>
                        <td className="px-3.5 py-2">{r.nama_kab}</td>
                        <td className="px-3.5 py-2">{r.nama_kec}</td>
                        <td className="px-3.5 py-2">{r.nama_kel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === "custom" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">Custom Database Builder</h3>
              <p className="text-xs text-slate-500">
                Buat tabel master baru agar otomatis muncul sebagai sumber Dropdown/Radio/Checkbox di Custom Form.
              </p>
            </div>
            <Button size="sm" onClick={() => setNewMasterOpen(true)}>
              <Database className="w-4 h-4" /> Buat Master Data Baru
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {customList.map((cm) => (
              <div
                key={cm.id}
                className="border border-slate-200 rounded-2xl p-4 bg-[#f6fbfc] space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">{cm.name}</div>
                    <Badge tone="teal" className="mt-1">
                      {cm.code}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="success"
                      onClick={() => setItemModal({ open: true, master: cm, editId: null, values: {} })}
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Data
                    </Button>
                    <Button
                      size="xs"
                      variant="danger"
                      onClick={() => handleDeleteCustomMaster(cm)}
                      title="Hapus Custom Master Ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl bg-white">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        {cm.columns.map((c) => (
                          <th key={c} className="px-2.5 py-2">
                            {c}
                          </th>
                        ))}
                        <th className="px-2.5 py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cm.items.map((it) => (
                        <tr key={it.id} className="hover:bg-slate-50/70">
                          {cm.columns.map((c) => (
                            <td key={c} className="px-2.5 py-2">
                              {it[c] || "-"}
                            </td>
                          ))}
                          <td className="px-2.5 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setItemModal({
                                    open: true,
                                    master: cm,
                                    editId: it.id,
                                    values: cm.columns.reduce((acc, col) => ({ ...acc, [col]: it[col] || "" }), {}),
                                  })
                                }
                                className="p-1 text-brand-600 hover:bg-brand-50 rounded-lg"
                                title="Edit Baris"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(it.id)}
                                className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg"
                                title="Hapus Baris"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal New Custom Master */}
      <Modal
        open={newMasterOpen}
        onClose={() => setNewMasterOpen(false)}
        title="Buat Custom Master Data Baru"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateCustomMaster} className="space-y-4">
          <FieldLabel label="Kode Master (Tanpa Spasi)" required>
            <Input
              placeholder="BEASISWA"
              value={newMaster.master_code}
              onChange={(e) => setNewMaster((p) => ({ ...p, master_code: e.target.value }))}
              required
            />
          </FieldLabel>
          <FieldLabel label="Nama Master" required>
            <Input
              placeholder="Master Sumber Beasiswa"
              value={newMaster.master_name}
              onChange={(e) => setNewMaster((p) => ({ ...p, master_name: e.target.value }))}
              required
            />
          </FieldLabel>
          <FieldLabel label="Kolom Data (pisahkan dengan koma)" required>
            <Input
              value={newMaster.columns}
              onChange={(e) => setNewMaster((p) => ({ ...p, columns: e.target.value }))}
              required
            />
          </FieldLabel>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setNewMasterOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Buat Master</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Add / Edit Custom Master Item */}
      <Modal
        open={itemModal.open}
        onClose={() => setItemModal({ open: false, master: null, editId: null, values: {} })}
        title={`${itemModal.editId ? "Edit" : "Tambah"} Data: ${itemModal.master?.name || ""}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddOrEditItem} className="space-y-4">
          {(itemModal.master?.columns || []).map((c) => (
            <FieldLabel key={c} label={c} required>
              <Input
                value={itemModal.values[c] || ""}
                onChange={(e) =>
                  setItemModal((p) => ({ ...p, values: { ...p.values, [c]: e.target.value } }))
                }
                required
              />
            </FieldLabel>
          ))}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setItemModal({ open: false, master: null, editId: null, values: {} })}
            >
              Batal
            </Button>
            <Button type="submit" variant="success" loading={saving}>
              {itemModal.editId ? "Simpan Perubahan" : "Simpan Item"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Simple Master (Prodi/Kaprodi/Pejabat/Dosen) */}
      <Modal
        open={simpleModal.open}
        onClose={() => setSimpleModal({ open: false, kind: "", data: {}, editId: null })}
        title={`${simpleModal.editId ? "Edit" : "Tambah"} Master ${simpleModal.kind.toUpperCase()}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveSimpleMaster} className="space-y-4">
          {simpleModal.kind === "prodi" && (
            <>
              <FieldLabel label="Jenjang">
                <Select
                  value={simpleModal.data.jenjang || "S1"}
                  onChange={(e) =>
                    setSimpleModal((p) => ({ ...p, data: { ...p.data, jenjang: e.target.value } }))
                  }
                >
                  <option>S1</option>
                  <option>S2</option>
                  <option>S3</option>
                  <option>Profesi</option>
                </Select>
              </FieldLabel>
              <FieldLabel label="Nama Program Studi" required>
                <Input
                  value={simpleModal.data.nama_prodi || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({
                      ...p,
                      data: { ...p.data, nama_prodi: e.target.value },
                    }))
                  }
                  required
                />
              </FieldLabel>
              <FieldLabel label="Singkatan">
                <Input
                  value={simpleModal.data.singkatan || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({
                      ...p,
                      data: { ...p.data, singkatan: e.target.value },
                    }))
                  }
                />
              </FieldLabel>
              <FieldLabel label="Kaprodi Pengampu">
                <Select
                  value={simpleModal.data.kaprodi_id || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({
                      ...p,
                      data: { ...p.data, kaprodi_id: e.target.value },
                    }))
                  }
                >
                  <option value="">-- Pilih Kaprodi --</option>
                  {(masters.kaprodi || []).map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama_kaprodi}
                    </option>
                  ))}
                </Select>
              </FieldLabel>
            </>
          )}
          {simpleModal.kind === "kaprodi" && (
            <>
              <FieldLabel label="Nama Kaprodi" required>
                <Input
                  value={simpleModal.data.nama_kaprodi || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({
                      ...p,
                      data: { ...p.data, nama_kaprodi: e.target.value },
                    }))
                  }
                  required
                />
              </FieldLabel>
              <FieldLabel label="NIP / NRP" required>
                <Input
                  value={simpleModal.data.nip_nrp || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({ ...p, data: { ...p.data, nip_nrp: e.target.value } }))
                  }
                  required
                />
              </FieldLabel>
              <FieldLabel label="Tugas Tambahan" required>
                <Input
                  value={simpleModal.data.tugas_tambahan || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({
                      ...p,
                      data: { ...p.data, tugas_tambahan: e.target.value },
                    }))
                  }
                  required
                />
              </FieldLabel>
              <FieldLabel label="Email">
                <Input
                  value={simpleModal.data.email || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({ ...p, data: { ...p.data, email: e.target.value } }))
                  }
                />
              </FieldLabel>
            </>
          )}
          {simpleModal.kind === "pejabat" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FieldLabel label="Kode Pejabat (Tanpa Spasi)" required>
                  <Input
                    placeholder="DEKAN / WD1 / KABAG_TU"
                    value={simpleModal.data.kode || ""}
                    onChange={(e) =>
                      setSimpleModal((p) => ({
                        ...p,
                        data: { ...p.data, kode: e.target.value.toUpperCase() },
                      }))
                    }
                    required
                  />
                </FieldLabel>
                <FieldLabel label="Atas Nama (a.n.)">
                  <Input
                    placeholder="a.n. Dekan"
                    value={simpleModal.data.a_n || ""}
                    onChange={(e) =>
                      setSimpleModal((p) => ({ ...p, data: { ...p.data, a_n: e.target.value } }))
                    }
                  />
                </FieldLabel>
              </div>
              <FieldLabel label="Jabatan Resmi" required>
                <Input
                  placeholder="Wakil Dekan Bidang Akademik"
                  value={simpleModal.data.jabatan || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({ ...p, data: { ...p.data, jabatan: e.target.value } }))
                  }
                  required
                />
              </FieldLabel>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FieldLabel label="Nama Lengkap Pejabat &amp; Gelar" required>
                  <Input
                    value={simpleModal.data.nama_pejabat || ""}
                    onChange={(e) =>
                      setSimpleModal((p) => ({
                        ...p,
                        data: { ...p.data, nama_pejabat: e.target.value },
                      }))
                    }
                    required
                  />
                </FieldLabel>
                <FieldLabel label="NIP" required>
                  <Input
                    value={simpleModal.data.nip || ""}
                    onChange={(e) =>
                      setSimpleModal((p) => ({ ...p, data: { ...p.data, nip: e.target.value } }))
                    }
                    required
                  />
                </FieldLabel>
              </div>
              <FieldLabel label="Upload Tanda Tangan (PNG/JPG) atau Nama File Aset Manual">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-50 border border-brand-200 text-xs font-bold text-brand-700 cursor-pointer hover:bg-brand-100">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Gambar TTD</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const fl = e.target.files?.[0];
                          e.target.value = "";
                          if (!fl) return;
                          const rd = new FileReader();
                          rd.onload = () => {
                            setSimpleModal((p) => ({
                              ...p,
                              data: {
                                ...p.data,
                                ttd_base64: rd.result,
                                ttd_asset: fl.name,
                              },
                            }));
                          };
                          rd.readAsDataURL(fl);
                        }}
                      />
                    </label>
                    {(simpleModal.data.ttd_base64 || simpleModal.data.ttd_asset) && (
                      <button
                        type="button"
                        onClick={() =>
                          setSimpleModal((p) => ({
                            ...p,
                            data: { ...p.data, ttd_base64: "", ttd_asset: "" },
                          }))
                        }
                        className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100"
                        title="Hapus Tanda Tangan"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <Input
                    placeholder="Opsional: nama file manual mis. ttd_wd1.png"
                    value={simpleModal.data.ttd_asset || ""}
                    onChange={(e) =>
                      setSimpleModal((p) => ({
                        ...p,
                        data: { ...p.data, ttd_asset: e.target.value },
                      }))
                    }
                  />
                </div>
              </FieldLabel>
            </>
          )}
          {simpleModal.kind === "dosen" && (
            <>
              <FieldLabel label="Nama Pegawai & Gelar" required>
                <Input
                  value={simpleModal.data.nama_pegawai || ""}
                  onChange={(e) =>
                    setSimpleModal((p) => ({
                      ...p,
                      data: { ...p.data, nama_pegawai: e.target.value },
                    }))
                  }
                  required
                />
              </FieldLabel>
              <FieldLabel label="Status">
                <Select
                  value={simpleModal.data.status || "Aktif"}
                  onChange={(e) =>
                    setSimpleModal((p) => ({ ...p, data: { ...p.data, status: e.target.value } }))
                  }
                >
                  <option>Aktif</option>
                  <option>Tugas Belajar</option>
                </Select>
              </FieldLabel>
              <FieldLabel label="Kategori">
                <Input
                  value={simpleModal.data.kategori || "PNS"}
                  onChange={(e) =>
                    setSimpleModal((p) => ({ ...p, data: { ...p.data, kategori: e.target.value } }))
                  }
                />
              </FieldLabel>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setSimpleModal({ open: false, kind: "", data: {}, editId: null })}
            >
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              {saving ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
