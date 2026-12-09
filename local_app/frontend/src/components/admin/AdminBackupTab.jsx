import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileJson,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import { FieldLabel, Input } from "../ui/Input";

export default function AdminBackupTab() {
  const { masters, refreshPublicData, refreshOutboxCount, toast } = useApp();
  const [stats, setStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(true);

  const [exporting, setExporting] = useState(false);

  const [restoreFile, setRestoreFile] = useState(null);
  const [restoreJson, setRestoreJson] = useState(null);
  const [restoring, setRestoring] = useState(false);

  const [deleteLetters, setDeleteLetters] = useState(true);
  const [confirmResetText, setConfirmResetText] = useState("");
  const [resetting, setResetting] = useState(false);

  const loadSummary = async () => {
    setLoadingStats(true);
    try {
      const s = await apiRequest("/api/admin/stats");
      setStats(s);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  const handleDownloadBackup = async () => {
    setExporting(true);
    try {
      const pkg = await apiRequest("/api/admin/backup");
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const fname = `backup-persuratan-fitk-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
        now.getDate()
      )}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json`;

      const blob = new Blob([JSON.stringify(pkg, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(`Backup lengkap (${fname}) berhasil diunduh!`);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setExporting(false);
    }
  };

  const handlePickRestoreFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        const dataObj = parsed?.data || parsed;
        if (
          !dataObj ||
          typeof dataObj !== "object" ||
          (!Array.isArray(dataObj.users) &&
            !Array.isArray(dataObj.custom_masters) &&
            !Array.isArray(dataObj.letter_types))
        ) {
          throw new Error("Struktur file JSON bukan backup Persuratan FITK yang valid.");
        }
        setRestoreFile(file.name);
        setRestoreJson(parsed);
        toast(`File backup '${file.name}' siap dipulihkan.`);
      } catch (err) {
        setRestoreFile(null);
        setRestoreJson(null);
        toast(err.message || "Gagal membaca file JSON backup.", "err");
      }
    };
    reader.readAsText(file, "utf-8");
  };

  const handleRestore = async () => {
    if (!restoreJson) {
      toast("Pilih file backup (.json) terlebih dahulu.", "warn");
      return;
    }
    if (
      !window.confirm(
        "Pulihkan seluruh data dari file backup ini? Data database saat ini akan digantikan oleh isi backup."
      )
    ) {
      return;
    }
    setRestoring(true);
    try {
      const res = await apiRequest("/api/admin/restore", {
        method: "POST",
        body: { backup: restoreJson },
      });
      toast(res.message || "Backup berhasil dipulihkan!");
      setRestoreFile(null);
      setRestoreJson(null);
      await Promise.all([loadSummary(), refreshPublicData(true), refreshOutboxCount()]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setRestoring(false);
    }
  };

  const handleResetDefault = async (e) => {
    e.preventDefault();
    if (confirmResetText.trim().toUpperCase() !== "RESET") {
      toast("Ketik kata RESET secara tepat untuk konfirmasi.", "warn");
      return;
    }
    setResetting(true);
    try {
      const res = await apiRequest("/api/admin/reset-default", {
        method: "POST",
        body: {
          confirm_text: confirmResetText.trim().toUpperCase(),
          delete_letters: deleteLetters,
        },
      });
      toast(res.message || "Sistem berhasil di-reset ke kondisi default.");
      setConfirmResetText("");
      await Promise.all([loadSummary(), refreshPublicData(true), refreshOutboxCount()]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setResetting(false);
    }
  };

  const customMasterCount = Object.keys(masters?.custom_masters || {}).length;
  const rData = restoreJson?.data || restoreJson || {};

  return (
    <div className="space-y-6">
      {/* Header & Ringkasan */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                Backup, Restore &amp; Reset Sistem
              </h3>
              <p className="text-xs text-slate-500">
                Cadangkan seluruh konfigurasi &amp; transaksi ke file JSON, pulihkan kembali, atau reset sistem ke kondisi awal sambil menjaga Master Data &amp; Custom Database.
              </p>
            </div>
          </div>
          {loadingStats && (
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Memuat ringkasan...
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-[11px] font-semibold text-slate-500">Format Surat</div>
            <div className="text-lg font-extrabold text-slate-900">{stats?.total_letters ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-[11px] font-semibold text-slate-500">Total Akun</div>
            <div className="text-lg font-extrabold text-slate-900">{stats?.total_users ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-[11px] font-semibold text-slate-500">Ajuan Surat</div>
            <div className="text-lg font-extrabold text-slate-900">{stats?.total_submissions ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-brand-50/70 border border-brand-200/70">
            <div className="text-[11px] font-semibold text-brand-700">Master Prodi &amp; Dosen</div>
            <div className="text-lg font-extrabold text-brand-900">
              {(masters?.prodi || []).length} / {(masters?.dosen || []).length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-brand-50/70 border border-brand-200/70">
            <div className="text-[11px] font-semibold text-brand-700">Master Pejabat</div>
            <div className="text-lg font-extrabold text-brand-900">
              {(masters?.pejabat || []).length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
            <div className="text-[11px] font-semibold text-emerald-700">Custom Database</div>
            <div className="text-lg font-extrabold text-emerald-900">{customMasterCount} tabel</div>
          </div>
        </div>
      </Card>

      {/* Backup & Restore Side by Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Card Backup */}
        <Card className="flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
                <Download className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
                  1. Backup Database (.JSON)
                </h4>
                <p className="text-xs text-slate-500">
                  Ekspor seluruh tabel akun, pengaturan, master data, custom database, format surat, pengajuan, nomor induk, &amp; outbox email.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 space-y-1.5">
              <div className="font-bold text-slate-800">Isi Paket Backup:</div>
              <ul className="list-disc pl-4 space-y-1">
                <li>Semua Role &amp; Pengguna (beserta password hash &amp; prodi binaan)</li>
                <li>Master Prodi, Kaprodi, Dosen, Pejabat, &amp; Custom Master Builder</li>
                <li>Format Surat, Custom Form, Kolom Tabel, &amp; Template Email 3 Status</li>
                <li>Riwayat Pengajuan Surat, Nomor Induk Surat, Pengaturan Sistem, &amp; Log Audit</li>
              </ul>
            </div>
          </div>

          <div className="pt-2">
            <Button onClick={handleDownloadBackup} loading={exporting} className="w-full sm:w-auto">
              <Download className="w-4 h-4" />
              {exporting ? "Menyiapkan File Backup..." : "Unduh Backup Lengkap (.JSON)"}
            </Button>
          </div>
        </Card>

        {/* Card Restore */}
        <Card className="flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Upload className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
                  2. Restore dari File Backup (.JSON)
                </h4>
                <p className="text-xs text-slate-500">
                  Pulihkan seluruh data dari file <code className="text-brand-700">.json</code> yang pernah diunduh sebelumnya.
                </p>
              </div>
            </div>

            <label className="flex items-center justify-center gap-2.5 px-4 py-4 bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-brand-50/40 hover:border-brand-300 transition text-xs font-bold text-slate-700">
              <FileJson className="w-5 h-5 text-brand-600 shrink-0" />
              <span className="truncate">
                {restoreFile ? `Terpilih: ${restoreFile}` : "Pilih File Backup (.json)..."}
              </span>
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => {
                  handlePickRestoreFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>

            {restoreJson && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <div className="font-extrabold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Pratinjau Isi File Backup
                </div>
                <div>
                  Diekspor: <b>{restoreJson?.backup_meta?.exported_at || "-"}</b> oleh{" "}
                  <b>{restoreJson?.backup_meta?.exported_by || "-"}</b>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Badge tone="green">Users: {(rData.users || []).length}</Badge>
                  <Badge tone="green">Surat: {(rData.letter_types || []).length}</Badge>
                  <Badge tone="green">Custom DB: {(rData.custom_masters || []).length}</Badge>
                  <Badge tone="green">Ajuan: {(rData.submissions || []).length}</Badge>
                  <Badge tone="green">No. Induk: {(rData.nomor_induk_surat || []).length}</Badge>
                </div>
              </div>
            )}
          </div>

          <div className="pt-2">
            <Button
              variant="warning"
              loading={restoring}
              disabled={!restoreJson}
              onClick={handleRestore}
              className="w-full sm:w-auto"
            >
              <RotateCcw className="w-4 h-4" />
              {restoring ? "Memulihkan Data..." : "Pulihkan Database Sekarang"}
            </Button>
          </div>
        </Card>
      </div>

      {/* Danger Zone: Reset to Default */}
      <Card className="border-rose-200 bg-gradient-to-br from-white to-rose-50/30">
        <div className="flex items-start gap-3 pb-4 mb-4 border-b border-rose-100">
          <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm sm:text-base font-extrabold text-rose-900">
              3. Reset to Default (Bersihkan Transaksi &amp; File Drive)
            </h4>
            <p className="text-xs text-rose-700 mt-0.5">
              Mengembalikan aplikasi ke keadaan bersih sebelum produksi. Disarankan mengunduh <b>Backup (.json)</b> terlebih dahulu sebelum menjalankan reset.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
          <div className="p-4 rounded-2xl bg-rose-50/80 border border-rose-200 text-xs text-rose-900 space-y-1.5">
            <div className="font-extrabold flex items-center gap-1.5 text-rose-800">
              <Trash2 className="w-4 h-4" /> Yang Akan Dihapus Permanen:
            </div>
            <ul className="list-disc pl-4 space-y-1">
              <li>Seluruh data pengajuan surat &amp; riwayat Nomor Induk Surat</li>
              <li>Seluruh <b>file yang diupload</b> pemohon &amp; <b>file PDF hasil generate</b> di Google Drive / Arsip</li>
              <li>Seluruh akun pengguna non-Superadmin (Mahasiswa, Verifikator, Dosen)</li>
              <li>Seluruh outbox email, token reset, log audit, &amp; reset counter nomor ke <b>0</b></li>
              <li>Format Surat &amp; template (.docx) jika opsi di bawah dicentang</li>
            </ul>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-900 space-y-1.5">
            <div className="font-extrabold flex items-center gap-1.5 text-emerald-800">
              <ShieldCheck className="w-4 h-4" /> Yang Tetap Aman &amp; Dipertahankan:
            </div>
            <ul className="list-disc pl-4 space-y-1">
              <li>Seluruh <b>Master-Master</b> (Prodi, Kaprodi, Dosen, Pejabat &amp; TTD, Wilayah)</li>
              <li>Seluruh <b>Custom Database</b> &amp; tabel dari <b>Custom Master Builder</b></li>
              <li>Seluruh Role Sistem &amp; akun <b>Superadmin</b> yang sedang aktif</li>
              <li>Pengaturan URL Portal Frontend</li>
            </ul>
          </div>
        </div>

        <form onSubmit={handleResetDefault} className="space-y-4">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={deleteLetters}
              onChange={(e) => setDeleteLetters(e.target.checked)}
              className="w-4 h-4 accent-rose-600"
            />
            Hapus juga seluruh Format Surat &amp; Form Builder (kembali 0 format surat seperti awal)
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <FieldLabel
              label="Konfirmasi Keamanan Reset"
              hint="Ketik tepat kata RESET (huruf besar) untuk mengaktifkan tombol."
              required
            >
              <Input
                value={confirmResetText}
                onChange={(e) => setConfirmResetText(e.target.value)}
                placeholder="Ketik: RESET"
              />
            </FieldLabel>
            <div className="sm:pb-[22px]">
              <Button
                type="submit"
                variant="danger"
                loading={resetting}
                disabled={confirmResetText.trim().toUpperCase() !== "RESET"}
                className="w-full sm:w-auto"
              >
                <Trash2 className="w-4 h-4" />
                {resetting ? "Mereset Sistem..." : "Reset to Default Sekarang"}
              </Button>
            </div>
          </div>
        </form>
      </Card>
    </div>
  );
}
