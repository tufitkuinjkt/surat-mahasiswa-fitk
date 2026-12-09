import React, { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Edit3,
  FileCode2,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import Modal from "../ui/Modal";
import { FieldLabel, Input, Select, Textarea } from "../ui/Input";

function deriveUiKind(item) {
  if (!item) return "TEKS";
  if (item.category === "UPLOAD") return "UPLOAD";
  if (item.category === "COLUMN_GROUP") return "COLUMN_GROUP";
  const fmt = item.input_format || "PLAIN";
  if (fmt === "DATE") return "TANGGAL";
  if (fmt === "TIME") return "WAKTU";
  if (fmt === "EMAIL") return "EMAIL";
  if (fmt === "DECIMAL" || Boolean(item.is_number_only)) return "ANGKA";
  if (["DROPDOWN", "RADIO", "CHECKBOX", "CASCADE"].includes(item.sub_type)) return "PILIHAN";
  return "TEKS";
}

function patchByUiKind(kind) {
  switch (kind) {
    case "UPLOAD":
      return { category: "UPLOAD", sub_type: "SHORT_TEXT", is_number_only: 0, input_format: "PLAIN" };
    case "COLUMN_GROUP":
      return { category: "COLUMN_GROUP", sub_type: "TABLE_GROUP", is_number_only: 0, input_format: "PLAIN" };
    case "PILIHAN":
      return { category: "TEXT", sub_type: "DROPDOWN", is_number_only: 0, input_format: "PLAIN" };
    case "ANGKA":
      return { category: "TEXT", sub_type: "SHORT_TEXT", is_number_only: 1, input_format: "PLAIN", text_case: "NONE" };
    case "TANGGAL":
      return { category: "TEXT", sub_type: "SHORT_TEXT", is_number_only: 0, input_format: "DATE", text_case: "NONE" };
    case "WAKTU":
      return { category: "TEXT", sub_type: "SHORT_TEXT", is_number_only: 0, input_format: "TIME", text_case: "NONE" };
    case "EMAIL":
      return { category: "TEXT", sub_type: "SHORT_TEXT", is_number_only: 0, input_format: "EMAIL", text_case: "LOWER" };
    case "TEKS":
    default:
      return { category: "TEXT", sub_type: "SHORT_TEXT", is_number_only: 0, input_format: "PLAIN" };
  }
}

export default function AdminCustomFormTab() {
  const { masters, refreshPublicData, toast } = useApp();
  const [letters, setLetters] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [subTab, setSubTab] = useState("general");
  const [emailMode, setEmailMode] = useState("APPROVED");
  const [saving, setSaving] = useState(false);

  // Create New Letter Modal
  const [newLetterOpen, setNewLetterOpen] = useState(false);
  const [newLt, setNewLt] = useState({
    kode: "",
    nama_surat: "",
    kategori: "Akademik",
    theme_color_hex: "#0d949e",
    requires_validation: true,
    verifier_type: "AKADEMIK",
  });
  const [dupModal, setDupModal] = useState({ open: false, source: null, kode: "", nama_surat: "" });

  // Field Editor Modal
  const [fieldModal, setFieldModal] = useState({ open: false, idx: -1, field: null });

  const loadAdminLetters = async (keepId = null) => {
    const d = await apiRequest("/api/admin/letters");
    const list = d.letters || [];
    setLetters(list);
    const targetId = keepId || selectedId || list[0]?.id;
    const found = list.find((x) => x.id === targetId) || list[0];
    if (found) {
      setSelectedId(found.id);
      const copy = JSON.parse(JSON.stringify(found));
      copy.template_body = JSON.parse(copy.template_body_json || "{}");
      setDraft(copy);
    } else {
      setSelectedId(null);
      setDraft(null);
    }
  };

  useEffect(() => {
    loadAdminLetters();
  }, []);

  const selectLetter = (lt) => {
    setSelectedId(lt.id);
    const copy = JSON.parse(JSON.stringify(lt));
    copy.template_body = JSON.parse(copy.template_body_json || "{}");
    setDraft(copy);
  };

  const handleCreateLetter = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest("/api/admin/letters", {
        method: "POST",
        body: {
          ...newLt,
          fields: [
            {
              label: "Email Aktif",
              placeholder_key: "Email Aktif",
              category: "TEXT",
              sub_type: "SHORT_TEXT",
              text_case: "LOWER",
              input_format: "EMAIL",
              is_required: 1,
              prefill_key: "email",
            },
            {
              label: "Nama Lengkap",
              placeholder_key: "Nama Lengkap",
              category: "TEXT",
              sub_type: "SHORT_TEXT",
              text_case: "UPPER",
              is_required: 1,
              prefill_key: "nama_lengkap",
            },
            {
              label: "NIM Mahasiswa",
              placeholder_key: "NIM Mahasiswa",
              category: "TEXT",
              sub_type: "SHORT_TEXT",
              is_number_only: 1,
              min_digit: 7,
              max_digit: 14,
              is_required: 1,
              prefill_key: "nim_nip",
            },
            {
              label: "Jenjang",
              placeholder_key: "Jenjang",
              category: "TEXT",
              sub_type: "DROPDOWN",
              options_source: "MASTER",
              master_code: "MASTER_PRODI",
              is_required: 1,
              prefill_key: "jenjang",
            },
            {
              label: "Program Studi",
              placeholder_key: "Program Studi",
              category: "TEXT",
              sub_type: "CASCADE",
              options_source: "MASTER",
              master_code: "MASTER_PRODI",
              cascade_parent_key: "Jenjang",
              is_required: 1,
              prefill_key: "prodi_nama",
            },
          ],
        },
      });
      toast(res.message);
      setNewLetterOpen(false);
      await Promise.all([loadAdminLetters(res.id), refreshPublicData()]);
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleDuplicateLetter = async (e) => {
    e.preventDefault();
    if (!dupModal.source) return;
    setSaving(true);
    try {
      const src = dupModal.source;
      const tplBody =
        typeof src.template_body === "object"
          ? src.template_body
          : JSON.parse(src.template_body_json || "{}");
      const cleanFields = (src.fields || []).map((f) => ({
        ...f,
        custom_options: f.custom_options || JSON.parse(f.custom_options_json || "[]"),
        columns: (f.columns || []).map((c) => ({
          ...c,
          custom_options: c.custom_options || JSON.parse(c.custom_options_json || "[]"),
        })),
      }));
      const res = await apiRequest("/api/admin/letters", {
        method: "POST",
        body: {
          ...src,
          kode: dupModal.kode,
          nama_surat: dupModal.nama_surat,
          template_body: tplBody,
          fields: cleanFields,
        },
      });
      toast(`Surat berhasil diduplikasi sebagai '${dupModal.kode}'!`);
      setDupModal({ open: false, source: null, kode: "", nama_surat: "" });
      await Promise.all([loadAdminLetters(res.id), refreshPublicData(true)]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLetter = async (lt) => {
    if (
      !window.confirm(
        `Hapus format surat "${lt.nama_surat}" (${lt.kode})? Tindakan ini tidak dapat dibatalkan.`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest(`/api/admin/letters/${lt.id}`, { method: "DELETE" });
      toast(res.message);
      await Promise.all([loadAdminLetters(null), refreshPublicData(true)]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAll = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const cleanFields = (draft.fields || []).map((f) => {
        let co = f.custom_options;
        if (!co) {
          try {
            co = JSON.parse(f.custom_options_json || "[]");
          } catch (_) {
            co = [];
          }
        }
        return { ...f, custom_options: co };
      });
      const res = await apiRequest(`/api/admin/letters/${draft.id}`, {
        method: "PUT",
        body: { ...draft, fields: cleanFields },
      });
      toast(res.message);
      await Promise.all([loadAdminLetters(draft.id), refreshPublicData()]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const moveField = (idx, dir) => {
    const arr = [...(draft.fields || [])];
    const tgt = idx + dir;
    if (tgt < 0 || tgt >= arr.length) return;
    [arr[idx], arr[tgt]] = [arr[tgt], arr[idx]];
    setDraft((p) => ({ ...p, fields: arr }));
  };

  const deleteField = (idx) => {
    setDraft((p) => ({
      ...p,
      fields: (p.fields || []).filter((_, i) => i !== idx),
    }));
  };

  const duplicateField = (idx) => {
    const src = JSON.parse(JSON.stringify(draft.fields[idx]));
    src.label = `${src.label} (Salinan)`;
    src.placeholder_key = `${src.placeholder_key} Salinan`;
    const next = [...(draft.fields || [])];
    next.splice(idx + 1, 0, src);
    setDraft((p) => ({ ...p, fields: next }));
    toast("Item form berhasil diduplikasi.");
  };

  const openFieldModal = (idx) => {
    if (idx < 0) {
      setFieldModal({
        open: true,
        idx: -1,
        field: {
          label: "",
          placeholder_key: "",
          category: "TEXT",
          sub_type: "SHORT_TEXT",
          text_case: "NONE",
          is_number_only: 0,
          min_digit: "",
          max_digit: "",
          input_format: "PLAIN",
          is_required: 1,
          options_source: "CUSTOM",
          master_code: "MASTER_PRODI",
          allow_other: 0,
          custom_options_text: "",
          allowed_extensions: "pdf,png,jpg",
          max_file_size_mb: 2,
          file_prefix: "LAMPIRAN",
          columns: [],
          status: "Aktif",
        },
      });
    } else {
      const f = JSON.parse(JSON.stringify(draft.fields[idx]));
      let txt = "";
      try {
        txt = JSON.parse(f.custom_options_json || "[]").join(", ");
      } catch (_) {
        txt = "";
      }
      const hydratedCols = (f.columns || []).map((c) => {
        let cTxt = "";
        try {
          cTxt = JSON.parse(c.custom_options_json || "[]").join(", ");
        } catch (_) {
          cTxt = "";
        }
        return {
          ...c,
          text_case: c.text_case || "NONE",
          is_number_only: c.is_number_only || 0,
          min_digit: c.min_digit ?? "",
          max_digit: c.max_digit ?? "",
          input_format: c.input_format || "PLAIN",
          options_source: c.options_source || "CUSTOM",
          master_code: c.master_code || "",
          cascade_parent_col_header: c.cascade_parent_col_header || "",
          allow_other: c.allow_other || 0,
          is_required: c.is_required ?? 1,
          custom_options_text: cTxt,
        };
      });
      setFieldModal({
        open: true,
        idx,
        field: { ...f, custom_options_text: txt, columns: hydratedCols },
      });
    }
  };

  const saveFieldModal = (e) => {
    e.preventDefault();
    const { idx, field } = fieldModal;
    const arrOpts = String(field.custom_options_text || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    const cleanedCols = (field.columns || []).map((c) => {
      const cArr = String(c.custom_options_text || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      return {
        ...c,
        min_digit: c.min_digit || null,
        max_digit: c.max_digit || null,
        custom_options: cArr,
        custom_options_json: JSON.stringify(cArr),
      };
    });
    const finalized = {
      ...field,
      custom_options: arrOpts,
      custom_options_json: JSON.stringify(arrOpts),
      columns: cleanedCols,
    };
    const nextFields = [...(draft.fields || [])];
    if (idx < 0) nextFields.push(finalized);
    else nextFields[idx] = finalized;
    setDraft((p) => ({ ...p, fields: nextFields }));
    setFieldModal({ open: false, idx: -1, field: null });
  };

  const uploadDocxTemplate = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiRequest("/api/admin/parse-docx", {
          method: "POST",
          body: { name: file.name, base64: reader.result },
        });
        setDraft((p) => ({
          ...p,
          template_doc_name: res.saved_name,
          _detected_placeholders: res.placeholders || [],
        }));
        toast(`Template ${res.saved_name} diunggah!`);
      } catch (err) {
        toast(err.message, "err");
      }
    };
    reader.readAsDataURL(file);
  };

  const masterList = Object.values(masters.custom_masters || {});

  return (
    <div className="space-y-6">
      {/* Top Panel: Full-Width Grid of Jenis Surat (so Builder below gets 100% width with zero horizontal scroll) */}
      <Card padding="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              Jenis Surat ({letters.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Pilih format surat di bawah untuk mengedit di Builder, atau duplikat / hapus surat.
            </p>
          </div>
          <Button size="sm" onClick={() => setNewLetterOpen(true)}>
            <Plus className="w-4 h-4" /> Surat Baru
          </Button>
        </div>
        {letters.length === 0 ? (
          <div className="text-xs text-slate-500 py-3 px-4 rounded-xl bg-slate-50 border border-dashed border-slate-200">
            Belum ada jenis surat terdaftar. Klik <b>+ Surat Baru</b> untuk memulai.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[260px] overflow-y-auto pr-1">
            {letters.map((lt) => {
              const active = lt.id === draft?.id;
              return (
                <div
                  key={lt.id}
                  style={{ borderLeftColor: lt.theme_color_hex }}
                  className={`p-3 rounded-xl border border-l-4 transition ${
                    active
                      ? "bg-brand-50 border-brand-400 shadow-sm"
                      : "bg-white border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => selectLetter(lt)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900">{lt.kode}</span>
                        <Badge tone={lt.requires_validation ? "amber" : "green"}>
                          {lt.requires_validation ? lt.verifier_type : "AUTO"}
                        </Badge>
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-slate-700 mt-1 break-words">
                        {lt.nama_surat}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setDupModal({
                            open: true,
                            source: lt,
                            kode: `${lt.kode}-COPY`,
                            nama_surat: `${lt.nama_surat} (Salinan)`,
                          })
                        }
                        className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                        title="Duplikat Surat Ini"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLetter(lt)}
                        className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                        title="Hapus Surat Ini"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Main Builder (Full Width, Spacious Box, Zero Horizontal Scroll) */}
      <div className="w-full">
        {!draft && (
          <Card className="text-center py-12 space-y-3 border-dashed">
            <h3 className="text-base font-extrabold text-slate-900">Belum Ada Format Surat</h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Seluruh format surat bawaan telah dikosongkan. Gunakan data di <b>Custom Database</b> dan klik tombol di bawah untuk membuat jenis surat pertama Anda.
            </p>
            <div className="pt-2">
              <Button onClick={() => setNewLetterOpen(true)}>
                <Plus className="w-4 h-4" /> Buat Format Surat Baru
              </Button>
            </div>
          </Card>
        )}
        {draft && (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Builder: {draft.nama_surat} ({draft.kode})
                </h3>
                <p className="text-xs text-slate-500">
                  Atur validasi, pemetaan verifikator, warna surat, folder penyimpanan, custom form, &amp; template.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setDupModal({
                      open: true,
                      source: draft,
                      kode: `${draft.kode}-COPY`,
                      nama_surat: `${draft.nama_surat} (Salinan)`,
                    })
                  }
                >
                  <Copy className="w-3.5 h-3.5" /> Duplikat Surat
                </Button>
                <Button variant="success" loading={saving} onClick={handleSaveAll}>
                  <Save className="w-4 h-4" />
                  {saving ? "Menyimpan..." : "Simpan Semua Konfigurasi"}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mb-5">
              {[
                ["general", "1. Pengaturan, Validasi, Warna & Folder"],
                ["fields", `2. Custom Form (${(draft.fields || []).length} Item)`],
                ["template", "3. Template Surat & Email"],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSubTab(k)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                    subTab === k
                      ? "bg-brand-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* Tab 1: General */}
            {subTab === "general" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FieldLabel label="Nama Surat">
                    <Input
                      value={draft.nama_surat}
                      onChange={(e) => setDraft((p) => ({ ...p, nama_surat: e.target.value }))}
                    />
                  </FieldLabel>
                  <div className="grid grid-cols-2 gap-3">
                    <FieldLabel label="Kategori">
                      <Input
                        value={draft.kategori}
                        onChange={(e) => setDraft((p) => ({ ...p, kategori: e.target.value }))}
                      />
                    </FieldLabel>
                    <FieldLabel label="Status">
                      <Select
                        value={draft.status}
                        onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value }))}
                      >
                        <option>Aktif</option>
                        <option>Draft</option>
                      </Select>
                    </FieldLabel>
                  </div>
                </div>

                <FieldLabel label="Deskripsi Singkat (Tampil di Katalog User)">
                  <Input
                    value={draft.deskripsi}
                    onChange={(e) => setDraft((p) => ({ ...p, deskripsi: e.target.value }))}
                  />
                </FieldLabel>

                <div className="p-4 rounded-2xl bg-[#f6fbfc] border border-brand-100 space-y-3">
                  <label className="flex items-center gap-2.5 text-sm font-bold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.requires_validation)}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, requires_validation: e.target.checked ? 1 : 0 }))
                      }
                      className="w-4 h-4 accent-brand-600"
                    />
                    Membutuhkan Validasi (Jika tidak dicentang, ajuan langsung terbit otomatis!)
                  </label>

                  {draft.requires_validation ? (
                    <FieldLabel label="Pemetaan Pihak Verifikator">
                      <Select
                        value={draft.verifier_type}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, verifier_type: e.target.value }))
                        }
                      >
                        <option value="AKADEMIK">Verifikator Tim Akademik / TU FITK</option>
                        <option value="PRODI">
                          Verifikator Oleh Prodi (Otomatis ambil dari Master Prodi / Master Kaprodi)
                        </option>
                      </Select>
                    </FieldLabel>
                  ) : (
                    <p className="text-xs text-emerald-700 font-semibold">
                      Mode Auto-Approve Aktif: surat langsung mendapat nomor induk global, PDF, subfolder Drive, &amp; email tanpa antrean verifikator.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <FieldLabel label="Warna Surat (Hex)">
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draft.theme_color_hex}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, theme_color_hex: e.target.value }))
                        }
                        className="w-11 h-10 p-1 rounded-xl border border-slate-200 cursor-pointer"
                      />
                      <Input
                        value={draft.theme_color_hex}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, theme_color_hex: e.target.value }))
                        }
                      />
                    </div>
                  </FieldLabel>
                  <FieldLabel label="Gaya Aksen Surat">
                    <Select
                      value={draft.accent_style}
                      onChange={(e) => setDraft((p) => ({ ...p, accent_style: e.target.value }))}
                    >
                      <option value="RIBBON">Corner Ribbon + Garis Kop</option>
                      <option value="CLASSIC">Klasik Garis Kop</option>
                    </Select>
                  </FieldLabel>
                  <FieldLabel label="Penandatangan &amp; Mode TTD">
                    <Select
                      value={draft.pejabat_kode}
                      onChange={(e) => setDraft((p) => ({ ...p, pejabat_kode: e.target.value }))}
                    >
                      {(masters.pejabat || []).map((pj) => (
                        <option key={pj.kode} value={pj.kode}>
                          {pj.jabatan} ({pj.nama_pejabat})
                        </option>
                      ))}
                      <option value="KAPRODI">Ketua Program Studi (Dinamis Master Kaprodi)</option>
                    </Select>
                  </FieldLabel>
                </div>

              </div>
            )}

            {/* Tab 2: Custom Form Fields */}
            {subTab === "fields" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">
                    Susunan di bawah menentukan form input user, aturan huruf/angka, &amp; batas upload.
                  </span>
                  <Button size="sm" onClick={() => openFieldModal(-1)}>
                    <Plus className="w-4 h-4" /> Tambah Isian Form
                  </Button>
                </div>

                {(() => {
                  const enrichedFields = (draft.fields || []).map((f, idx) => {
                    const kindLabel = deriveUiKind(f);
                    const desc =
                      kindLabel === "UPLOAD"
                        ? `Upload (${f.allowed_extensions}, maks ${f.max_file_size_mb} MB)`
                        : kindLabel === "COLUMN_GROUP"
                        ? `Tabel Kolom (${(f.columns || []).length} kolom)`
                        : kindLabel === "ANGKA"
                        ? `Angka (${f.input_format === "DECIMAL" ? "Bisa Koma/Desimal" : "Bilangan Bulat"} • ${f.min_digit || 0}-${f.max_digit || "∞"} digit)`
                        : kindLabel === "TANGGAL"
                        ? "Tanggal (Format: DD MMMM YYYY)"
                        : kindLabel === "WAKTU"
                        ? "Waktu (Format: HH:MM)"
                        : kindLabel === "EMAIL"
                        ? "Email Valid (lowercase)"
                        : `${f.sub_type} • Huruf:${f.text_case} ${
                            f.options_source === "MASTER" ? "• Master:" + f.master_code : ""
                          } ${f.allow_other ? "• +Lainnya" : ""}`;
                    const renderActions = () => (
                      <div className="flex items-center justify-end gap-1 flex-nowrap">
                        <button
                          type="button"
                          onClick={() => moveField(idx, -1)}
                          className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100"
                          title="Geser ke atas"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveField(idx, 1)}
                          className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100"
                          title="Geser ke bawah"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateField(idx)}
                          className="p-1.5 border border-slate-200 text-slate-600 bg-white rounded-lg hover:bg-brand-50 hover:text-brand-700"
                          title="Duplikat Baris Form"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openFieldModal(idx)}
                          className="p-1.5 border border-brand-200 text-brand-700 bg-brand-50 rounded-lg hover:bg-brand-100"
                          title="Edit Aturan"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteField(idx)}
                          className="p-1.5 border border-rose-200 text-rose-600 bg-rose-50 rounded-lg hover:bg-rose-100"
                          title="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                    return { f, idx, kindLabel, desc, renderActions };
                  });

                  return (
                    <>
                      {/* Mobile Stacked Cards (No Horizontal Scroll) */}
                      <div className="md:hidden space-y-2.5">
                        {enrichedFields.map(({ f, idx, kindLabel, desc, renderActions }) => (
                          <div
                            key={idx}
                            className="p-3 bg-white border border-slate-200 rounded-xl space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-extrabold text-slate-500">#{idx + 1}</span>
                                  <Badge tone="teal">{kindLabel}</Badge>
                                </div>
                                <div className="font-bold text-sm text-slate-900 mt-1 break-words">
                                  {f.label}
                                </div>
                                <code className="text-[11px] text-brand-700 break-all">
                                  {`{{${f.placeholder_key}}}`}
                                </code>
                              </div>
                            </div>
                            <p className="text-xs text-slate-600 break-words">{desc}</p>
                            <div className="pt-1 border-t border-slate-100 flex justify-end">
                              {renderActions()}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Desktop Full-Width Wrapping Table (Zero Left-Right Scroll) */}
                      <div className="hidden md:block border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-xs text-left table-auto">
                          <thead className="bg-slate-50 border-b border-slate-200">
                            <tr>
                              <th className="px-3 py-2.5 w-10">#</th>
                              <th className="px-3 py-2.5">Label &amp; Placeholder</th>
                              <th className="px-3 py-2.5 w-32">Kategori</th>
                              <th className="px-3 py-2.5">Aturan Validasi</th>
                              <th className="px-3 py-2.5 text-right w-44">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {enrichedFields.map(({ f, idx, kindLabel, desc, renderActions }) => (
                              <tr key={idx} className="hover:bg-slate-50/70">
                                <td className="px-3 py-2.5 font-bold align-top">{idx + 1}</td>
                                <td className="px-3 py-2.5 align-top break-words">
                                  <div className="font-bold text-slate-900">{f.label}</div>
                                  <code className="text-[11px] text-brand-700 break-all">
                                    {`{{${f.placeholder_key}}}`}
                                  </code>
                                </td>
                                <td className="px-3 py-2.5 align-top">
                                  <Badge tone="teal">{kindLabel}</Badge>
                                </td>
                                <td className="px-3 py-2.5 text-slate-600 align-top break-words">{desc}</td>
                                <td className="px-3 py-2.5 align-top">{renderActions()}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* Tab 3: Template & Email */}
            {subTab === "template" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FieldLabel label="Upload Template (.docx) — Deteksi Placeholder Otomatis">
                    <div className="flex items-center gap-2">
                      <label className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5 bg-slate-50 border border-dashed border-brand-300 rounded-xl cursor-pointer hover:bg-brand-50/40 text-xs font-semibold text-slate-700">
                        <FileCode2 className="w-4 h-4 text-brand-600 shrink-0" />
                        <span className="truncate">
                          {draft.template_doc_name
                            ? `Aktif: ${draft.template_doc_name}`
                            : "Pilih file .docx..."}
                        </span>
                        <input
                          type="file"
                          accept=".docx"
                          className="sr-only"
                          onChange={(e) => {
                            uploadDocxTemplate(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {draft.template_doc_name && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraft((p) => ({
                              ...p,
                              template_doc_name: "",
                              _detected_placeholders: undefined,
                            }));
                            toast("Upload template dibatalkan.");
                          }}
                          className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 shrink-0"
                          title="Batalkan upload template"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {draft._detected_placeholders && (
                      <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                        Placeholder terdeteksi: {draft._detected_placeholders.join(", ") || "-"}
                      </p>
                    )}
                  </FieldLabel>

                  <FieldLabel label="Atau Tempel Link Google Docs / Drive Template">
                    <Input
                      placeholder="https://docs.google.com/document/d/..."
                      value={draft.template_link || ""}
                      onChange={(e) => setDraft((p) => ({ ...p, template_link: e.target.value }))}
                    />
                  </FieldLabel>
                </div>

                <FieldLabel label="Judul Dokumen Surat">
                  <Input
                    value={draft.template_body?.title || ""}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        template_body: { ...p.template_body, title: e.target.value },
                      }))
                    }
                  />
                </FieldLabel>

                <FieldLabel label="Paragraf Isi Surat (Gunakan {{Nama Placeholder}} untuk mailing otomatis)">
                  <Textarea
                    rows={4}
                    value={(draft.template_body?.body || []).join("\n")}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        template_body: {
                          ...p.template_body,
                          body: e.target.value.split("\n").filter(Boolean),
                        },
                      }))
                    }
                  />
                </FieldLabel>

                {(() => {
                  const emailKeyMap = {
                    APPROVED: {
                      subj: "email_subject_approved",
                      body: "email_body_approved",
                      label: "1. Diterima (Surat Terbit)",
                      defaultSubj: `[Terbit] ${draft.nama_surat} - {{Nomor Ajuan}}`,
                      defaultBody:
                        "Yth. {{Nama Lengkap}},\n\nSurat Anda telah terbit.\nNomor Surat: {{Nomor Surat}}\nLink PDF: {{Link PDF}}\nView Surat: {{Link View Surat}}",
                    },
                    REVISION: {
                      subj: "email_subject_revision",
                      body: "email_body_revision",
                      label: "2. Revisi (Minta Perbaikan)",
                      defaultSubj: `[Revisi] ${draft.nama_surat} - {{Nomor Ajuan}}`,
                      defaultBody:
                        "Yth. {{Nama Lengkap}},\n\nPengajuan {{Nomor Ajuan}} memerlukan perbaikan dengan catatan:\n{{Catatan}}\n\nSilakan perbaiki melalui menu Riwayat Saya.",
                    },
                    REJECTED: {
                      subj: "email_subject_rejected",
                      body: "email_body_rejected",
                      label: "3. Ditolak (Pengajuan Ditolak)",
                      defaultSubj: `[Ditolak] ${draft.nama_surat} - {{Nomor Ajuan}}`,
                      defaultBody:
                        "Yth. {{Nama Lengkap}},\n\nMohon maaf, pengajuan {{Nomor Ajuan}} ditolak dengan alasan:\n{{Catatan}}",
                    },
                  };
                  const emCfg = emailKeyMap[emailMode] || emailKeyMap.APPROVED;
                  return (
                    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-extrabold text-slate-900">
                            Pengaturan Template Email Notifikasi (3 Status)
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Pilih status di dropdown untuk mengatur subjek &amp; isi email masing-masing.
                          </div>
                        </div>
                        <div className="w-full sm:w-64">
                          <Select value={emailMode} onChange={(e) => setEmailMode(e.target.value)}>
                            <option value="APPROVED">1. Diterima (Surat Terbit)</option>
                            <option value="REVISION">2. Revisi (Minta Perbaikan)</option>
                            <option value="REJECTED">3. Ditolak</option>
                          </Select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FieldLabel label={`Subjek Email (${emCfg.label})`}>
                          <Input
                            placeholder={emCfg.defaultSubj}
                            value={draft[emCfg.subj] || ""}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, [emCfg.subj]: e.target.value }))
                            }
                          />
                        </FieldLabel>
                        <FieldLabel
                          label={`Isi Email (${emCfg.label})`}
                          hint="Placeholder: {{Nama Lengkap}}, {{NIM Mahasiswa}}, {{Nomor Ajuan}}, {{Nomor Surat}}, {{Link PDF}}, {{Link View Surat}}, {{Catatan}}"
                        >
                          <Textarea
                            rows={4}
                            placeholder={emCfg.defaultBody}
                            value={draft[emCfg.body] || ""}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, [emCfg.body]: e.target.value }))
                            }
                          />
                        </FieldLabel>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </Card>
        )}
      </div>

      {/* Modal New Letter */}
      <Modal
        open={newLetterOpen}
        onClose={() => setNewLetterOpen(false)}
        title="Buat Jenis Surat Baru"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateLetter} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <FieldLabel label="Kode Surat" required>
              <Input
                placeholder="SK-CUTI"
                value={newLt.kode}
                onChange={(e) => setNewLt((p) => ({ ...p, kode: e.target.value }))}
                required
              />
            </FieldLabel>
            <FieldLabel label="Nama Surat" required>
              <Input
                placeholder="Surat Keterangan Cuti"
                value={newLt.nama_surat}
                onChange={(e) => setNewLt((p) => ({ ...p, nama_surat: e.target.value }))}
                required
              />
            </FieldLabel>
            <FieldLabel label="Kategori">
              <Input
                value={newLt.kategori}
                onChange={(e) => setNewLt((p) => ({ ...p, kategori: e.target.value }))}
              />
            </FieldLabel>
            <FieldLabel label="Warna Tema Surat">
              <input
                type="color"
                value={newLt.theme_color_hex}
                onChange={(e) => setNewLt((p) => ({ ...p, theme_color_hex: e.target.value }))}
                className="w-full h-10 p-1 rounded-xl border border-slate-200 cursor-pointer"
              />
            </FieldLabel>
          </div>
          <label className="flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={newLt.requires_validation}
              onChange={(e) => setNewLt((p) => ({ ...p, requires_validation: e.target.checked }))}
              className="w-4 h-4 accent-brand-600"
            />
            Membutuhkan Validasi Verifikator
          </label>
          {newLt.requires_validation && (
            <FieldLabel label="Pihak Verifikator">
              <Select
                value={newLt.verifier_type}
                onChange={(e) => setNewLt((p) => ({ ...p, verifier_type: e.target.value }))}
              >
                <option value="AKADEMIK">Verifikator Akademik / TU FITK</option>
                <option value="PRODI">Verifikator Prodi (Ambil dari Master Prodi / Kaprodi)</option>
              </Select>
            </FieldLabel>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setNewLetterOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Buat &amp; Buka Builder</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Field Builder */}
      <Modal
        open={fieldModal.open}
        onClose={() => setFieldModal({ open: false, idx: -1, field: null })}
        title={fieldModal.idx < 0 ? "Tambah Pertanyaan Custom Form" : "Edit Aturan Pertanyaan"}
        maxWidth="max-w-5xl"
      >
        {fieldModal.field && (
          <form onSubmit={saveFieldModal} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <FieldLabel label="Label Pertanyaan" required>
                <Input
                  value={fieldModal.field.label}
                  required
                  onChange={(e) => {
                    const v = e.target.value;
                    setFieldModal((p) => ({
                      ...p,
                      field: {
                        ...p.field,
                        label: v,
                        placeholder_key: p.idx < 0 ? v : p.field.placeholder_key,
                      },
                    }));
                  }}
                />
              </FieldLabel>
              <FieldLabel label="Nama Placeholder Template {{...}}" required>
                <Input
                  value={fieldModal.field.placeholder_key}
                  required
                  onChange={(e) =>
                    setFieldModal((p) => ({
                      ...p,
                      field: { ...p.field, placeholder_key: e.target.value },
                    }))
                  }
                />
              </FieldLabel>
            </div>

            {(() => {
              const uiKind = deriveUiKind(fieldModal.field);
              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                    <FieldLabel label="Jenis Isian Utama">
                      <Select
                        value={uiKind}
                        onChange={(e) =>
                          setFieldModal((p) => ({
                            ...p,
                            field: { ...p.field, ...patchByUiKind(e.target.value) },
                          }))
                        }
                      >
                        <option value="TEKS">1. Teks (Isian Singkat / Paragraf)</option>
                        <option value="PILIHAN">2. Pilihan (Single / Multiple / Dropdown / Cascade)</option>
                        <option value="ANGKA">3. Angka (Digit &amp; Desimal/Koma)</option>
                        <option value="TANGGAL">4. Tanggal (Otomatis DD MMMM YYYY)</option>
                        <option value="WAKTU">5. Waktu (Format HH:MM)</option>
                        <option value="EMAIL">6. Email Valid</option>
                        <option value="UPLOAD">7. Upload Berkas</option>
                        <option value="COLUMN_GROUP">8. Form dengan Kolom Tabel</option>
                      </Select>
                    </FieldLabel>
                    <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(fieldModal.field.is_required)}
                        onChange={(e) =>
                          setFieldModal((p) => ({
                            ...p,
                            field: { ...p.field, is_required: e.target.checked ? 1 : 0 },
                          }))
                        }
                        className="w-4 h-4 accent-brand-600"
                      />
                      Wajib Diisi User
                    </label>
                  </div>

                  {uiKind === "TEKS" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-2xl bg-[#f6fbfc] border border-brand-100">
                      <FieldLabel label="Sub-Tipe Teks">
                        <Select
                          value={
                            fieldModal.field.sub_type === "LONG_TEXT" ? "LONG_TEXT" : "SHORT_TEXT"
                          }
                          onChange={(e) =>
                            setFieldModal((p) => ({
                              ...p,
                              field: { ...p.field, sub_type: e.target.value },
                            }))
                          }
                        >
                          <option value="SHORT_TEXT">Isian Singkat (1 Baris)</option>
                          <option value="LONG_TEXT">Paragraf / Teks Panjang</option>
                        </Select>
                      </FieldLabel>
                      <FieldLabel label="Ketentuan Huruf (Otomatis Saat Ketik)">
                        <Select
                          value={fieldModal.field.text_case || "NONE"}
                          onChange={(e) =>
                            setFieldModal((p) => ({
                              ...p,
                              field: { ...p.field, text_case: e.target.value },
                            }))
                          }
                        >
                          <option value="NONE">Normal / Bebas</option>
                          <option value="UPPER">UPPERCASE (Besar Semua)</option>
                          <option value="LOWER">lowercase (Kecil Semua)</option>
                          <option value="TITLE">Hanya Besar Depan (Title Case)</option>
                        </Select>
                      </FieldLabel>
                    </div>
                  )}

                  {uiKind === "ANGKA" && (
                    <div className="p-4 rounded-2xl bg-[#f6fbfc] border border-brand-100 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <FieldLabel label="Min Digit">
                          <Input
                            type="number"
                            value={fieldModal.field.min_digit ?? ""}
                            onChange={(e) =>
                              setFieldModal((p) => ({
                                ...p,
                                field: { ...p.field, min_digit: e.target.value || null },
                              }))
                            }
                          />
                        </FieldLabel>
                        <FieldLabel label="Max Digit">
                          <Input
                            type="number"
                            value={fieldModal.field.max_digit ?? ""}
                            onChange={(e) =>
                              setFieldModal((p) => ({
                                ...p,
                                field: { ...p.field, max_digit: e.target.value || null },
                              }))
                            }
                          />
                        </FieldLabel>
                        <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={fieldModal.field.input_format === "DECIMAL"}
                            onChange={(e) =>
                              setFieldModal((p) => ({
                                ...p,
                                field: {
                                  ...p.field,
                                  input_format: e.target.checked ? "DECIMAL" : "PLAIN",
                                  is_number_only: 1,
                                },
                              }))
                            }
                            className="w-4 h-4 accent-brand-600"
                          />
                          Pakai Koma / Desimal (mis. IPK 3,85)
                        </label>
                      </div>
                    </div>
                  )}

                  {uiKind === "TANGGAL" && (
                    <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 font-medium">
                      Input kalender tanggal. Hasil pada PDF dan View Surat otomatis diformat ke{" "}
                      <b>DD MMMM YYYY</b> (contoh: <b>31 Agustus 2026</b>).
                    </div>
                  )}

                  {uiKind === "WAKTU" && (
                    <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 font-medium">
                      Input waktu 24 jam dengan format baku <b>HH:MM</b> (contoh: <b>09:30</b>).
                    </div>
                  )}

                  {uiKind === "EMAIL" && (
                    <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 font-medium">
                      Validasi otomatis alamat email aktif dan diubah ke huruf kecil (<b>lowercase</b>).
                    </div>
                  )}

                  {uiKind === "PILIHAN" && (
                    <div className="p-4 rounded-2xl bg-[#f6fbfc] border border-brand-100 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <FieldLabel label="Model Pilihan">
                          <Select
                            value={fieldModal.field.sub_type || "DROPDOWN"}
                            onChange={(e) =>
                              setFieldModal((p) => ({
                                ...p,
                                field: { ...p.field, sub_type: e.target.value },
                              }))
                            }
                          >
                            <option value="RADIO">Single Choice (Radio)</option>
                            <option value="CHECKBOX">Multiple Choice (Checkbox)</option>
                            <option value="DROPDOWN">Dropdown</option>
                            <option value="CASCADE">Cascade Master</option>
                          </Select>
                        </FieldLabel>
                        <FieldLabel label="Sumber Pilihan">
                          <Select
                            value={fieldModal.field.options_source || "CUSTOM"}
                            onChange={(e) =>
                              setFieldModal((p) => ({
                                ...p,
                                field: { ...p.field, options_source: e.target.value },
                              }))
                            }
                          >
                            <option value="MASTER">Dari Master Data (Custom Database)</option>
                            <option value="CUSTOM">Buat Sendiri (Manual)</option>
                          </Select>
                        </FieldLabel>
                        <FieldLabel label="Ketentuan Tulisan Pilihan">
                          <Select
                            value={fieldModal.field.text_case || "NONE"}
                            onChange={(e) =>
                              setFieldModal((p) => ({
                                ...p,
                                field: { ...p.field, text_case: e.target.value },
                              }))
                            }
                          >
                            <option value="NONE">Berdasarkan Sistem (Asli)</option>
                            <option value="UPPER">BESAR SEMUA (UPPERCASE)</option>
                            <option value="TITLE">Besar Awal Kata (Kecuali Singkatan)</option>
                            <option value="LOWER">kecil semua (lowercase)</option>
                          </Select>
                        </FieldLabel>
                      </div>

                      {fieldModal.field.options_source === "MASTER" ? (
                        <FieldLabel label="Pilih Tabel Master">
                          <Select
                            value={fieldModal.field.master_code || "MASTER_PRODI"}
                            onChange={(e) =>
                              setFieldModal((p) => ({
                                ...p,
                                field: { ...p.field, master_code: e.target.value },
                              }))
                            }
                          >
                            {masterList.map((m) => (
                              <option key={m.code} value={m.code}>
                                {m.name} ({m.code})
                              </option>
                            ))}
                          </Select>
                        </FieldLabel>
                      ) : (
                        <FieldLabel label="Daftar Pilihan (pisahkan koma)">
                          <Input
                            placeholder="Opsi A, Opsi B"
                            value={fieldModal.field.custom_options_text || ""}
                            onChange={(e) =>
                              setFieldModal((p) => ({
                                ...p,
                                field: { ...p.field, custom_options_text: e.target.value },
                              }))
                            }
                          />
                        </FieldLabel>
                      )}

                      <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(fieldModal.field.allow_other)}
                          onChange={(e) =>
                            setFieldModal((p) => ({
                              ...p,
                              field: { ...p.field, allow_other: e.target.checked ? 1 : 0 },
                            }))
                          }
                          className="w-4 h-4 accent-brand-600"
                        />
                        Munculkan Kolom &quot;Lainnya&quot; (Atur Lainnya)
                      </label>
                    </div>
                  )}
                </>
              );
            })()}

            {fieldModal.field.category === "UPLOAD" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 p-4 rounded-2xl bg-[#f6fbfc] border border-brand-100">
                <FieldLabel label="Ekstensi Diizinkan (koma)">
                  <Input
                    value={fieldModal.field.allowed_extensions || "pdf,png,jpg"}
                    onChange={(e) =>
                      setFieldModal((p) => ({
                        ...p,
                        field: { ...p.field, allowed_extensions: e.target.value },
                      }))
                    }
                  />
                </FieldLabel>
                <FieldLabel label="Maksimal Ukuran (MB)">
                  <Input
                    type="number"
                    step="0.5"
                    value={fieldModal.field.max_file_size_mb || 2}
                    onChange={(e) =>
                      setFieldModal((p) => ({
                        ...p,
                        field: {
                          ...p.field,
                          max_file_size_mb: parseFloat(e.target.value || "2"),
                        },
                      }))
                    }
                  />
                </FieldLabel>
                <FieldLabel label="Prefix Nama File">
                  <Input
                    value={fieldModal.field.file_prefix || "FILE"}
                    onChange={(e) =>
                      setFieldModal((p) => ({
                        ...p,
                        field: { ...p.field, file_prefix: e.target.value },
                      }))
                    }
                  />
                </FieldLabel>
              </div>
            )}

            {fieldModal.field.category === "COLUMN_GROUP" && (
              <div className="p-4 rounded-2xl bg-[#f6fbfc] border border-brand-100 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold text-slate-800">
                      Kolom-Kolom Tabel (1 Surat = 1 Tabel)
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Atur lengkap ketentuan huruf, angka/digit, format, pilihan master/manual, &amp; opsi lainnya per kolom.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="secondary"
                    onClick={() =>
                      setFieldModal((p) => ({
                        ...p,
                        field: {
                          ...p.field,
                          columns: [
                            ...(p.field.columns || []),
                            {
                              col_header: `Kolom ${(p.field.columns || []).length + 1}`,
                              sub_type: "SHORT_TEXT",
                              text_case: "NONE",
                              is_number_only: 0,
                              min_digit: "",
                              max_digit: "",
                              input_format: "PLAIN",
                              options_source: "CUSTOM",
                              master_code: "",
                              cascade_parent_col_header: "",
                              allow_other: 0,
                              custom_options_text: "",
                              is_required: 1,
                            },
                          ],
                        },
                      }))
                    }
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Kolom
                  </Button>
                </div>

                {(fieldModal.field.columns || []).length === 0 && (
                  <div className="text-center py-4 text-xs text-slate-500 bg-white border border-dashed border-slate-200 rounded-xl">
                    Belum ada kolom. Klik <b>+ Tambah Kolom</b> untuk menambah kolom tabel.
                  </div>
                )}

                <div className="space-y-3">
                  {(fieldModal.field.columns || []).map((c, ci) => {
                    const updateCol = (patch) => {
                      const cols = [...fieldModal.field.columns];
                      cols[ci] = { ...cols[ci], ...patch };
                      setFieldModal((p) => ({ ...p, field: { ...p.field, columns: cols } }));
                    };
                    const moveCol = (dir) => {
                      const cols = [...fieldModal.field.columns];
                      const tgt = ci + dir;
                      if (tgt < 0 || tgt >= cols.length) return;
                      [cols[ci], cols[tgt]] = [cols[tgt], cols[ci]];
                      setFieldModal((p) => ({ ...p, field: { ...p.field, columns: cols } }));
                    };
                    const colKind = deriveUiKind(c);
                    const isChoiceCol = colKind === "PILIHAN";

                    return (
                      <div
                        key={ci}
                        className="p-3.5 bg-white border border-slate-200 rounded-2xl space-y-3 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                            <Badge tone="teal">Kolom {ci + 1}</Badge>
                            <Input
                              placeholder="Nama Header Kolom"
                              value={c.col_header}
                              required
                              onChange={(e) => updateCol({ col_header: e.target.value })}
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(c.is_required)}
                                onChange={(e) => updateCol({ is_required: e.target.checked ? 1 : 0 })}
                                className="w-3.5 h-3.5 accent-brand-600"
                              />
                              Wajib
                            </label>
                            <button
                              type="button"
                              onClick={() => moveCol(-1)}
                              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100"
                              title="Geser ke atas"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveCol(1)}
                              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100"
                              title="Geser ke bawah"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <Button
                              type="button"
                              variant="danger"
                              size="xs"
                              onClick={() => {
                                const cols = fieldModal.field.columns.filter((_, idxC) => idxC !== ci);
                                setFieldModal((p) => ({ ...p, field: { ...p.field, columns: cols } }));
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>

                        {/* Baris 1: Jenis Isian Kolom + Ketentuan Spesifik */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <FieldLabel label="Jenis Isian Kolom">
                            <Select
                              value={colKind}
                              onChange={(e) => updateCol(patchByUiKind(e.target.value))}
                            >
                              <option value="TEKS">Teks (Singkat / Paragraf)</option>
                              <option value="PILIHAN">Pilihan (Dropdown / Radio / Cascade)</option>
                              <option value="ANGKA">Angka (Digit &amp; Desimal/Koma)</option>
                              <option value="TANGGAL">Tanggal (DD MMMM YYYY)</option>
                              <option value="WAKTU">Waktu (HH:MM)</option>
                              <option value="EMAIL">Email</option>
                            </Select>
                          </FieldLabel>

                          {colKind === "TEKS" && (
                            <FieldLabel label="Model Teks &amp; Ketentuan Huruf">
                              <div className="grid grid-cols-2 gap-2">
                                <Select
                                  value={c.sub_type === "LONG_TEXT" ? "LONG_TEXT" : "SHORT_TEXT"}
                                  onChange={(e) => updateCol({ sub_type: e.target.value })}
                                >
                                  <option value="SHORT_TEXT">Singkat</option>
                                  <option value="LONG_TEXT">Paragraf</option>
                                </Select>
                                <Select
                                  value={c.text_case || "NONE"}
                                  onChange={(e) => updateCol({ text_case: e.target.value })}
                                >
                                  <option value="NONE">Bebas</option>
                                  <option value="UPPER">KAPITAL</option>
                                  <option value="LOWER">kecil</option>
                                  <option value="TITLE">Besar Depan</option>
                                </Select>
                              </div>
                            </FieldLabel>
                          )}

                          {colKind === "PILIHAN" && (
                            <FieldLabel label="Model &amp; Tulisan Pilihan">
                              <div className="grid grid-cols-2 gap-2">
                                <Select
                                  value={c.sub_type || "DROPDOWN"}
                                  onChange={(e) => updateCol({ sub_type: e.target.value })}
                                >
                                  <option value="DROPDOWN">Dropdown</option>
                                  <option value="CASCADE">Cascade Master</option>
                                  <option value="RADIO">Single Choice (Radio)</option>
                                </Select>
                                <Select
                                  value={c.text_case || "NONE"}
                                  onChange={(e) => updateCol({ text_case: e.target.value })}
                                >
                                  <option value="NONE">Berdasarkan Sistem</option>
                                  <option value="UPPER">BESAR SEMUA</option>
                                  <option value="TITLE">Besar Awal (Kec. Singkatan)</option>
                                  <option value="LOWER">kecil semua</option>
                                </Select>
                              </div>
                            </FieldLabel>
                          )}
                        </div>

                        {colKind === "ANGKA" && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                            <FieldLabel label="Min Digit">
                              <Input
                                type="number"
                                value={c.min_digit ?? ""}
                                onChange={(e) => updateCol({ min_digit: e.target.value })}
                              />
                            </FieldLabel>
                            <FieldLabel label="Max Digit">
                              <Input
                                type="number"
                                value={c.max_digit ?? ""}
                                onChange={(e) => updateCol({ max_digit: e.target.value })}
                              />
                            </FieldLabel>
                            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={c.input_format === "DECIMAL"}
                                onChange={(e) =>
                                  updateCol({
                                    input_format: e.target.checked ? "DECIMAL" : "PLAIN",
                                    is_number_only: 1,
                                  })
                                }
                                className="w-3.5 h-3.5 accent-brand-600"
                              />
                              Pakai Koma / Desimal
                            </label>
                          </div>
                        )}

                        {/* Baris 2b: Ketentuan Pilihan (Master / Manual / Cascade / Lainnya) */}
                        {isChoiceCol && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <FieldLabel label="Sumber Pilihan">
                                <Select
                                  value={c.options_source || "CUSTOM"}
                                  onChange={(e) => updateCol({ options_source: e.target.value })}
                                >
                                  <option value="MASTER">Dari Master Data</option>
                                  <option value="CUSTOM">Buat Sendiri (Manual)</option>
                                </Select>
                              </FieldLabel>

                              {c.options_source === "MASTER" ? (
                                <FieldLabel label="Pilih Tabel Master">
                                  <Select
                                    value={c.master_code || ""}
                                    onChange={(e) => updateCol({ master_code: e.target.value })}
                                  >
                                    <option value="">-- Pilih Master Data --</option>
                                    {masterList.map((m) => (
                                      <option key={m.code} value={m.code}>
                                        {m.name} ({m.code})
                                      </option>
                                    ))}
                                  </Select>
                                </FieldLabel>
                              ) : (
                                <FieldLabel label="Daftar Pilihan Manual (pisahkan koma)">
                                  <Input
                                    placeholder="Ketua, Sekretaris, Anggota"
                                    value={c.custom_options_text || ""}
                                    onChange={(e) => updateCol({ custom_options_text: e.target.value })}
                                  />
                                </FieldLabel>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(c.allow_other)}
                                  onChange={(e) => updateCol({ allow_other: e.target.checked ? 1 : 0 })}
                                  className="w-3.5 h-3.5 accent-brand-600"
                                />
                                Munculkan Opsi &quot;Lainnya&quot;
                              </label>
                              {c.sub_type === "CASCADE" && (
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-semibold text-slate-600">
                                    Induk Kolom:
                                  </span>
                                  <Input
                                    className="py-1 text-xs w-36"
                                    placeholder="mis. Jenjang"
                                    value={c.cascade_parent_col_header || ""}
                                    onChange={(e) =>
                                      updateCol({ cascade_parent_col_header: e.target.value })
                                    }
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setFieldModal({ open: false, idx: -1, field: null })}
              >
                Batal
              </Button>
              <Button type="submit">Terapkan ke Form</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Duplicate Letter */}
      <Modal
        open={dupModal.open}
        onClose={() => setDupModal({ open: false, source: null, kode: "", nama_surat: "" })}
        title="Duplikat Format Surat"
        subtitle={`Menyalin seluruh form, warna, & template dari '${dupModal.source?.kode || ""}'`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleDuplicateLetter} className="space-y-4">
          <FieldLabel label="Kode Surat Baru (Unik)" required>
            <Input
              value={dupModal.kode}
              onChange={(e) =>
                setDupModal((p) => ({
                  ...p,
                  kode: e.target.value.toUpperCase().replace(/\s+/g, "-"),
                }))
              }
              required
            />
          </FieldLabel>
          <FieldLabel label="Nama Surat Baru" required>
            <Input
              value={dupModal.nama_surat}
              onChange={(e) => setDupModal((p) => ({ ...p, nama_surat: e.target.value }))}
              required
            />
          </FieldLabel>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setDupModal({ open: false, source: null, kode: "", nama_surat: "" })}
            >
              Batal
            </Button>
            <Button type="submit" loading={saving}>
              <Copy className="w-3.5 h-3.5" /> Duplikat Sekarang
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
