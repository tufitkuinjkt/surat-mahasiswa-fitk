import React, { useState } from "react";
import { Database, Plus, Search, Trash2 } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import Modal from "../ui/Modal";
import { FieldLabel, Input, Select } from "../ui/Input";

export default function AdminCustomDbTab() {
  const { masters, refreshPublicData, toast } = useApp();
  const [subTab, setSubTab] = useState("prodi");
  const [wilQuery, setWilQuery] = useState("");
  const [wilRes, setWilRes] = useState(null);

  const [newMasterOpen, setNewMasterOpen] = useState(false);
  const [newMaster, setNewMaster] = useState({ master_code: "", master_name: "", columns: "Nama,Keterangan" });

  const [itemModal, setItemModal] = useState({ open: false, master: null, values: {} });
  const [simpleModal, setSimpleModal] = useState({ open: false, kind: "", data: {} });

  const customList = Object.values(masters.custom_masters || {}).filter((x) => !x.is_system);

  const subTabs = [
    ["prodi", `Master Prodi (${(masters.prodi || []).length})`],
    ["kaprodi", `Master Kaprodi (${(masters.kaprodi || []).length})`],
    ["dosen", `Master Dosen (${(masters.dosen || []).length})`],
    ["wilayah", "Master Wilayah (83.762)"],
    ["custom", `Custom Master Builder (${customList.length})`],
  ];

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
      await refreshPublicData();
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/admin/custom-masters/${itemModal.master.id}/items`, {
        method: "POST",
        body: { data: itemModal.values },
      });
      toast("Item master berhasil ditambahkan.");
      setItemModal({ open: false, master: null, values: {} });
      await refreshPublicData();
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleDeleteItem = async (itemId) => {
    if (!window.confirm("Hapus item ini?")) return;
    try {
      await apiRequest(`/api/admin/custom-masters/items/${itemId}`, { method: "DELETE" });
      toast("Item dihapus.");
      await refreshPublicData();
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleSaveSimpleMaster = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/admin/master/${simpleModal.kind}`, {
        method: "POST",
        body: simpleModal.data,
      });
      toast("Data master berhasil disimpan.");
      setSimpleModal({ open: false, kind: "", data: {} });
      await refreshPublicData();
    } catch (err) {
      toast(err.message, "err");
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 mb-5">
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

      {subTab === "prodi" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-slate-900">Master Program Studi</h3>
            <Button
              size="sm"
              onClick={() =>
                setSimpleModal({
                  open: true,
                  kind: "prodi",
                  data: { jenjang: "S1", nama_prodi: "", singkatan: "" },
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(masters.prodi || []).map((p) => (
                  <tr key={p.id}>
                    <td className="px-3.5 py-2.5 font-extrabold text-brand-700">{p.jenjang}</td>
                    <td className="px-3.5 py-2.5 font-semibold">{p.nama_lengkap_upper}</td>
                    <td className="px-3.5 py-2.5">{p.singkatan}</td>
                    <td className="px-3.5 py-2.5">{p.kaprodi_id || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "kaprodi" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-slate-900">Master Ketua Program Studi</h3>
            <Button
              size="sm"
              onClick={() =>
                setSimpleModal({
                  open: true,
                  kind: "kaprodi",
                  data: { nama_kaprodi: "", nip_nrp: "", tugas_tambahan: "", email: "" },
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(masters.kaprodi || []).map((k) => (
                  <tr key={k.id}>
                    <td className="px-3.5 py-2.5 font-bold">{k.nama_kaprodi}</td>
                    <td className="px-3.5 py-2.5">{k.nip_nrp}</td>
                    <td className="px-3.5 py-2.5">{k.tugas_tambahan}</td>
                    <td className="px-3.5 py-2.5">{k.email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "dosen" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-slate-900">
              Master Dosen ({(masters.dosen || []).length} Data)
            </h3>
            <Button
              size="sm"
              onClick={() =>
                setSimpleModal({
                  open: true,
                  kind: "dosen",
                  data: { nama_pegawai: "", status: "Aktif", kategori: "PNS" },
                })
              }
            >
              <Plus className="w-4 h-4" /> Tambah Dosen
            </Button>
          </div>
          <div className="max-h-96 overflow-y-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-3.5 py-2.5">Nama Pegawai &amp; Gelar</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5">Kategori</th>
                  <th className="px-3.5 py-2.5">Kepegawaian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(masters.dosen || []).map((d) => (
                  <tr key={d.id}>
                    <td className="px-3.5 py-2.5 font-bold">{d.nama_pegawai}</td>
                    <td className="px-3.5 py-2.5">{d.status}</td>
                    <td className="px-3.5 py-2.5">{d.kategori}</td>
                    <td className="px-3.5 py-2.5">{d.jenis_kepegawaian}</td>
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
                  <Button
                    size="xs"
                    variant="success"
                    onClick={() => setItemModal({ open: true, master: cm, values: {} })}
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Data
                  </Button>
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
                        <th className="px-2.5 py-2 text-right">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cm.items.map((it) => (
                        <tr key={it.id}>
                          {cm.columns.map((c) => (
                            <td key={c} className="px-2.5 py-2">
                              {it[c] || "-"}
                            </td>
                          ))}
                          <td className="px-2.5 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(it.id)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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

      {/* Modal Add Custom Master Item */}
      <Modal
        open={itemModal.open}
        onClose={() => setItemModal({ open: false, master: null, values: {} })}
        title={`Tambah Data: ${itemModal.master?.name || ""}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddItem} className="space-y-4">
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
              onClick={() => setItemModal({ open: false, master: null, values: {} })}
            >
              Batal
            </Button>
            <Button type="submit" variant="success">
              Simpan Item
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Simple Master (Prodi/Kaprodi/Dosen) */}
      <Modal
        open={simpleModal.open}
        onClose={() => setSimpleModal({ open: false, kind: "", data: {} })}
        title={`Tambah Master ${simpleModal.kind.toUpperCase()}`}
        maxWidth="max-w-md"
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
              onClick={() => setSimpleModal({ open: false, kind: "", data: {} })}
            >
              Batal
            </Button>
            <Button type="submit">Simpan</Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
