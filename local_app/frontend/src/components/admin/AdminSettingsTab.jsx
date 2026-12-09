import React, { useEffect, useState } from "react";
import { Hash, Link2, Loader2, RotateCcw, Save, Settings } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import { FieldLabel, Input, Select } from "../ui/Input";

const ROMAN_M = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export default function AdminSettingsTab() {
  const { toast, refreshPublicData } = useApp();
  const [form, setForm] = useState({
    portal_base_url: "https://surat-mahasiswa-fitk.pages.dev",
    nomor_induk_last: 227,
    nomor_surat_digits: 0,
    last_nomor_surat_resmi: "",
    nomor_surat_pattern_default: "B-{{NOMOR}}/F1/KM.01.3/{{BULAN_ROMAWI}}/{{TAHUN}}",
    next_nomor_surat_preview: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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

  const cleanPreviewUrl = `${String(
    form.portal_base_url || "https://surat-mahasiswa-fitk.pages.dev"
  ).replace(/\/$/, "")}/?page=login`;

  return (
    <Card className="w-full max-w-5xl">
      <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-100">
        <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
          <Settings className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            Pengaturan Sistem &amp; Penomoran Tahunan
          </h3>
          <p className="text-xs text-slate-500">
            Atur domain portal tautan email/QR dan baca atau reset lanjutan Nomor Surat Resmi tiap pergantian tahun.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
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
        </div>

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
