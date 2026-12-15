import React, { useEffect, useState } from "react";
import {
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Hash,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Upload,
  Wrench,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import { FieldLabel, Input, Select, Textarea } from "../ui/Input";

const ROMAN_M = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

function compressImageToDataUrl(file, maxW = 1400) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => resolve(String(reader.result || ""));
      img.onload = () => {
        try {
          const ratio = img.width > maxW ? maxW / img.width : 1;
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const isPng = /png|webp/i.test(file.type || file.name || "");
          resolve(canvas.toDataURL(isPng ? "image/png" : "image/jpeg", 0.88));
        } catch (_) {
          resolve(String(reader.result || ""));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export default function AdminSettingsTab() {
  const { toast, refreshPublicData } = useApp();
  const [form, setForm] = useState({
    portal_base_url: "https://surat-mahasiswa-fitk.pages.dev",
    nomor_induk_last: 227,
    nomor_surat_digits: 0,
    last_nomor_surat_resmi: "",
    nomor_surat_pattern_default: "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}",
    next_nomor_surat_preview: "",
    banner_enabled: "1",
    banner_image_url: "",
    banner_title: "Layanan Surat Mahasiswa FITK",
    banner_subtitle: "UIN Syarif Hidayatullah Jakarta",
    maintenance_mode: "0",
    maintenance_message:
      "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi.",
    maintenance_dev_key: "fitk-dev-2026",
    footer_copyright: "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const d = await apiRequest("/api/admin/settings");
      if (d?.settings) {
        setForm((p) => ({
          ...p,
          ...d.settings,
          portal_base_url: d.settings.portal_base_url || "https://surat-mahasiswa-fitk.pages.dev",
          nomor_induk_last: d.settings.nomor_induk_last ?? 227,
          nomor_surat_digits: Number(d.settings.nomor_surat_digits ?? 0),
          nomor_surat_pattern_default:
            d.settings.nomor_surat_pattern_default ||
            "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}",
          banner_enabled: String(d.settings.banner_enabled ?? "1") === "0" ? "0" : "1",
          banner_image_url: d.settings.banner_image_url || "",
          banner_title: d.settings.banner_title || "Layanan Surat Mahasiswa FITK",
          banner_subtitle: d.settings.banner_subtitle || "UIN Syarif Hidayatullah Jakarta",
          maintenance_mode: String(d.settings.maintenance_mode ?? "0") === "1" ? "1" : "0",
          maintenance_message:
            d.settings.maintenance_message ||
            "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi.",
          maintenance_dev_key: d.settings.maintenance_dev_key || "fitk-dev-2026",
          footer_copyright:
            d.settings.footer_copyright ||
            "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist",
        }));
      }
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest("/api/admin/settings", {
        method: "PUT",
        body: {
          portal_base_url: String(form.portal_base_url || "").trim().replace(/\/$/, ""),
          nomor_induk_last: Math.max(0, parseInt(form.nomor_induk_last, 10) || 0),
          nomor_surat_digits: Math.max(0, parseInt(form.nomor_surat_digits, 10) || 0),
          nomor_surat_pattern_default: String(form.nomor_surat_pattern_default || "").trim(),
          banner_enabled: form.banner_enabled === "0" ? "0" : "1",
          banner_image_url: String(form.banner_image_url || "").trim(),
          banner_title: String(form.banner_title || "").trim() || "Layanan Surat Mahasiswa FITK",
          banner_subtitle: String(form.banner_subtitle || "").trim() || "UIN Syarif Hidayatullah Jakarta",
          maintenance_mode: form.maintenance_mode === "1" ? "1" : "0",
          maintenance_message: String(form.maintenance_message || "").trim(),
          maintenance_dev_key: String(form.maintenance_dev_key || "").trim() || "fitk-dev-2026",
          footer_copyright:
            String(form.footer_copyright || "").trim() ||
            "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist",
        },
      });
      if (res?.settings) {
        setForm((p) => ({ ...p, ...res.settings }));
      }
      toast(res.message || "Pengaturan sistem berhasil disimpan.");
      await refreshPublicData(true);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadBannerFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\//i.test(file.type || "")) {
      toast("Pilih file gambar (JPG, PNG, WEBP, atau GIF).", "err");
      return;
    }
    setUploadingBanner(true);
    try {
      const b64 = await compressImageToDataUrl(file, 1400);
      const res = await apiRequest("/api/admin/upload-banner", {
        method: "POST",
        body: { name: file.name, base64: b64 },
      });
      if (res?.url) {
        setForm((p) => ({ ...p, banner_image_url: res.url, banner_enabled: "1" }));
        toast(res.message || "Gambar banner berhasil diganti!");
        await refreshPublicData(true);
      }
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleCopyText = async (txt, label) => {
    try {
      await navigator.clipboard.writeText(txt);
      toast(`${label} berhasil disalin.`);
    } catch (_) {
      toast(`Salin manual: ${txt}`, "warn");
    }
  };

  const generateRandomDevKey = () => {
    const rand = Math.random().toString(36).slice(2, 8);
    setForm((p) => ({ ...p, maintenance_dev_key: `fitk-dev-${rand}` }));
  };

  const handleResetYearly = () => {
    if (
      !window.confirm(
        "Reset Nomor Induk Terakhir ke 0? Surat berikutnya yang diterbitkan akan bernomor urut 1."
      )
    ) {
      return;
    }
    setForm((p) => ({ ...p, nomor_induk_last: 0 }));
  };

  if (loading) {
    return (
      <Card className="py-12 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
        Memuat pengaturan sistem...
      </Card>
    );
  }

  const now = new Date();
  const nextNum = Math.max(0, parseInt(form.nomor_induk_last, 10) || 0) + 1;
  const digitsCfg = Math.max(0, parseInt(form.nomor_surat_digits, 10) || 0);
  const nextNumFormatted = digitsCfg > 1 ? String(nextNum).padStart(digitsCfg, "0") : String(nextNum);
  const bulR = ROMAN_M[now.getMonth() + 1] || "XII";
  const bul2 = String(now.getMonth() + 1).padStart(2, "0");
  const thn = String(now.getFullYear());
  const liveContinuationPreview = String(
    form.nomor_surat_pattern_default || "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}"
  )
    .split("{{NOMOR}}")
    .join(nextNumFormatted)
    .split("{{BULAN_ROMAWI}}")
    .join(bulR)
    .split("{{BULAN_ANGKA}}")
    .join(bul2)
    .split("{{TAHUN}}")
    .join(thn);

  const portalRoot = String(
    form.portal_base_url || "https://surat-mahasiswa-fitk.pages.dev"
  ).replace(/\/$/, "");
  const cleanPreviewUrl = `${portalRoot}/?page=login`;
  const devKeyClean = String(form.maintenance_dev_key || "fitk-dev-2026").trim() || "fitk-dev-2026";
  const devPreviewUrl = `${portalRoot}/?dev=${encodeURIComponent(devKeyClean)}`;
  const devLocalOriginUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/?dev=${encodeURIComponent(devKeyClean)}`
      : devPreviewUrl;

  const isBannerOn = form.banner_enabled !== "0";
  const isMaintOn = form.maintenance_mode === "1";

  return (
    <Card className="w-full max-w-5xl">
      <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-100">
        <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
          <Settings className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            Pengaturan Sistem, Banner &amp; Web Maintenance
          </h3>
          <p className="text-xs text-slate-500">
            Atur domain portal, banner gambar beranda, mode pemeliharaan web beserta link Dev Preview, serta penomoran tahunan.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* 1. Portal URL */}
        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
            <Link2 className="w-4 h-4 text-brand-600" />
            <span>URL Portal (Tautan Email Reset Password, View Surat &amp; QR Code)</span>
          </div>
          <FieldLabel
            label="URL Dasar Portal Frontend"
            hint={`Tautan email & QR otomatis mengarah ke: ${cleanPreviewUrl}`}
            required
          >
            <Input
              type="url"
              value={form.portal_base_url}
              onChange={(e) => setForm((p) => ({ ...p, portal_base_url: e.target.value }))}
              placeholder="https://surat-mahasiswa-fitk.pages.dev"
              required
            />
          </FieldLabel>
          <FieldLabel
            label="Teks Copyright Footer (Website & Email)"
            hint="Ditampilkan pada footer halaman utama, halaman maintenance, dan footer email notifikasi."
          >
            <Input
              value={form.footer_copyright || ""}
              onChange={(e) => setForm((p) => ({ ...p, footer_copyright: e.target.value }))}
              placeholder="© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist"
            />
          </FieldLabel>
        </div>

        {/* 2. Banner Gambar UIN (Aktif/Nonaktif & Editabel) */}
        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
              <ImageIcon className="w-4 h-4 text-brand-600" />
              <span>Gambar Banner Halaman Utama (Hero UIN / FITK)</span>
            </div>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({ ...p, banner_enabled: isBannerOn ? "0" : "1" }))
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                isBannerOn
                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                  : "bg-slate-200/80 border-slate-300 text-slate-700"
              }`}
            >
              {isBannerOn ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              {isBannerOn ? "Status: AKTIF (Ditampilkan)" : "Status: TIDAK AKTIF (Disembunyikan)"}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-5 space-y-2">
              <div className="rounded-xl border border-slate-200 bg-white p-2">
                <img
                  src={form.banner_image_url || "/images/banner_surat_fitk.jpg"}
                  onError={(ev) => {
                    ev.currentTarget.src = "/images/banner_surat_fitk.jpg";
                  }}
                  alt="Preview Banner UIN FITK"
                  className={`w-full h-36 object-cover rounded-lg transition ${
                    isBannerOn ? "opacity-100" : "opacity-40 grayscale"
                  }`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer transition">
                  {uploadingBanner ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingBanner ? "Mengunggah..." : "Ganti Gambar Banner"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingBanner}
                    onChange={handleUploadBannerFile}
                    className="hidden"
                  />
                </label>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setForm((p) => ({ ...p, banner_image_url: "" }))}
                >
                  Reset Default
                </Button>
              </div>
            </div>

            <div className="md:col-span-7 space-y-3">
              <FieldLabel
                label="Atau Masukkan URL Gambar Manual"
                hint="Kosongkan untuk memakai banner bawaan FITK (/images/banner_surat_fitk.jpg)"
              >
                <Input
                  value={form.banner_image_url || ""}
                  onChange={(e) => setForm((p) => ({ ...p, banner_image_url: e.target.value }))}
                  placeholder="https://... atau unggah gambar di sebelah kiri"
                />
              </FieldLabel>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FieldLabel label="Judul Kartu Banner">
                  <Input
                    value={form.banner_title || ""}
                    onChange={(e) => setForm((p) => ({ ...p, banner_title: e.target.value }))}
                    placeholder="Layanan Surat Mahasiswa FITK"
                  />
                </FieldLabel>
                <FieldLabel label="Subjudul Kartu Banner">
                  <Input
                    value={form.banner_subtitle || ""}
                    onChange={(e) => setForm((p) => ({ ...p, banner_subtitle: e.target.value }))}
                    placeholder="UIN Syarif Hidayatullah Jakarta"
                  />
                </FieldLabel>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Web Maintenance Mode + Dev Preview Link + Admin Access */}
        <div
          className={`p-4 rounded-2xl border space-y-4 transition ${
            isMaintOn
              ? "border-amber-300 bg-amber-50/70"
              : "border-slate-200 bg-slate-50/50"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
              <Wrench className={`w-4 h-4 ${isMaintOn ? "text-amber-600" : "text-brand-600"}`} />
              <span>Web Maintenance Mode, Link Dev Preview &amp; Akses Admin</span>
            </div>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({ ...p, maintenance_mode: isMaintOn ? "0" : "1" }))
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                isMaintOn
                  ? "bg-amber-600 border-amber-700 text-white"
                  : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              {isMaintOn ? "Maintenance: AKTIF (Publik Ditutup)" : "Maintenance: NONAKTIF (Website Normal)"}
            </button>
          </div>

          <FieldLabel
            label="Pesan Pemeliharaan (Tampil ke Mahasiswa / Pengunjung Publik)"
          >
            <Textarea
              rows={2}
              value={form.maintenance_message || ""}
              onChange={(e) => setForm((p) => ({ ...p, maintenance_message: e.target.value }))}
              placeholder="Sistem sedang dalam pemeliharaan berkala..."
            />
          </FieldLabel>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-5">
              <FieldLabel
                label="Kunci / Token Dev Preview"
                hint="Digunakan pada parameter ?dev=... untuk membuka website secara penuh saat maintenance."
              >
                <div className="flex items-center gap-2">
                  <Input
                    value={form.maintenance_dev_key || ""}
                    onChange={(e) => setForm((p) => ({ ...p, maintenance_dev_key: e.target.value }))}
                    placeholder="fitk-dev-2026"
                  />
                  <Button type="button" variant="outline" size="xs" onClick={generateRandomDevKey} title="Acak Token Dev">
                    <RefreshCw className="w-3.5 h-3.5" /> Acak
                  </Button>
                </div>
              </FieldLabel>
            </div>

            <div className="md:col-span-7 space-y-2.5">
              <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-brand-600" />
                    Link Dev Preview (Uji Hasil Perbaikan Sebelum Publik Dibuka)
                  </span>
                </div>
                <div className="text-xs font-mono text-slate-800 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200 break-all">
                  {devPreviewUrl}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => handleCopyText(devPreviewUrl, "Link Dev Preview")}
                  >
                    <Copy className="w-3.5 h-3.5" /> Salin Link Dev
                  </Button>
                  <a
                    href={devLocalOriginUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 text-[11px] font-bold transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Buka Preview Dev
                  </a>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => handleCopyText(cleanPreviewUrl, "Link Login Admin")}
                  >
                    <Copy className="w-3.5 h-3.5" /> Salin Link Login Admin
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Penomoran Tahunan */}
        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
              <Hash className="w-4 h-4 text-brand-600" />
              <span>Counter &amp; Lanjutan Nomor Induk Surat</span>
            </div>
            <Button type="button" variant="outline" size="xs" onClick={handleResetYearly}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset ke 0 (Tahun Baru)
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-white border border-slate-200">
              <div className="text-[11px] font-semibold text-slate-400">Nomor Surat Terakhir Terbit</div>
              <div className="font-extrabold text-slate-900 mt-0.5 break-all">
                {form.last_nomor_surat_resmi || "-"}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-brand-50/60 border border-brand-200">
              <div className="text-[11px] font-semibold text-brand-700">Terusan Nomor Surat Berikutnya</div>
              <div className="font-extrabold text-brand-800 mt-0.5 break-all">
                {liveContinuationPreview}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-3">
              <FieldLabel
                label="Nomor Induk Terakhir"
                hint={`Urut berikutnya: ${nextNumFormatted}`}
                required
              >
                <Input
                  type="number"
                  min={0}
                  value={form.nomor_induk_last}
                  onChange={(e) => setForm((p) => ({ ...p, nomor_induk_last: e.target.value }))}
                  required
                />
              </FieldLabel>
            </div>
            <div className="md:col-span-4">
              <FieldLabel
                label="Pengaturan Digit Nomor"
                hint="Misal 3 digit: urut 1 menjadi 001"
              >
                <Select
                  value={String(form.nomor_surat_digits ?? 0)}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, nomor_surat_digits: parseInt(e.target.value, 10) || 0 }))
                  }
                >
                  <option value="0">Tanpa Nol Depan (1, 2, 228)</option>
                  <option value="2">2 Digit (01, 02, ...)</option>
                  <option value="3">3 Digit (001, 002, ...)</option>
                  <option value="4">4 Digit (0001, 0002, ...)</option>
                  <option value="5">5 Digit (00001, 00002, ...)</option>
                </Select>
              </FieldLabel>
            </div>
            <div className="md:col-span-5">
              <FieldLabel
                label="Pola Default Terusan Nomor Surat"
                hint="Variabel: {{NOMOR}}, {{BULAN_ROMAWI}}, {{BULAN_ANGKA}}, {{TAHUN}}"
              >
                <Input
                  value={form.nomor_surat_pattern_default || ""}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, nomor_surat_pattern_default: e.target.value }))
                  }
                  placeholder="B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}"
                />
              </FieldLabel>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" loading={saving}>
            <Save className="w-4 h-4" />
            {saving ? "Menyimpan..." : "Simpan Pengaturan Sistem"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
