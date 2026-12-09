import React, { useEffect, useState } from "react";
import { Hash, Link2, Loader2, RotateCcw, Save, Settings } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import { FieldLabel, Input } from "../ui/Input";

export default function AdminSettingsTab() {
  const { toast, refreshPublicData } = useApp();
  const [form, setForm] = useState({
    portal_base_url: "https://surat-mahasiswa-fitk.pages.dev",
    nomor_induk_last: 227,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const d = await apiRequest("/api/admin/settings");
      if (d?.settings) {
        setForm({
          portal_base_url: d.settings.portal_base_url || "https://surat-mahasiswa-fitk.pages.dev",
          nomor_induk_last: d.settings.nomor_induk_last ?? 227,
        });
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
        },
      });
      if (res?.settings) {
        setForm(res.settings);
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

  const cleanPreviewUrl = `${String(form.portal_base_url || "https://surat-mahasiswa-fitk.pages.dev").replace(/\/$/, "")}/?page=login`;

  return (
    <Card className="max-w-3xl">
      <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-100">
        <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
          <Settings className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            Pengaturan Sistem &amp; Penomoran Tahunan
          </h3>
          <p className="text-xs text-slate-500">
            Atur domain portal tautan email reset password dan reset Nomor Induk Surat tiap pergantian tahun.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
            <Link2 className="w-4 h-4 text-brand-600" />
            <span>Tautan Portal pada Email Reset Password &amp; Verifikasi</span>
          </div>
          <FieldLabel
            label="URL Dasar Portal Frontend"
            hint={`Contoh tampilan tautan di email: ${cleanPreviewUrl}`}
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

        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
              <Hash className="w-4 h-4 text-brand-600" />
              <span>Counter Nomor Induk Surat Terakhir</span>
            </div>
            <Button type="button" variant="outline" size="xs" onClick={handleResetYearly}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset ke 0 (Tahun Baru)
            </Button>
          </div>
          <FieldLabel
            label="Nomor Induk Terakhir Saat Ini"
            hint={`Surat berikutnya yang terbit otomatis mendapat nomor urut ${Number(form.nomor_induk_last || 0) + 1}.`}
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
