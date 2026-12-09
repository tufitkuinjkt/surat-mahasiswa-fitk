import React, { useState } from "react";
import { CheckCircle2, Clock, Download, ExternalLink, FileSearch, RotateCcw, XCircle } from "lucide-react";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { StatusBadge } from "../components/ui/Badge";
import { Input } from "../components/ui/Input";
import { FadeUp } from "../components/ui/Motion";

export default function TrackingPage() {
  const { navigate, toast } = useApp();
  const [query, setQuery] = useState("");
  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleTrack = async (e) => {
    if (e) e.preventDefault();
    const target = query.trim();
    if (!target) return;
    setLoading(true);
    try {
      const res = await apiRequest(`/api/public/tracking?q=${encodeURIComponent(target)}`);
      setTracking(res.tracking);
    } catch (err) {
      setTracking(null);
      toast(err.message, "err");
    } finally {
      setLoading(false);
    }
  };

  const getSteps = (t) => {
    const st = t.status_surat;
    return [
      { label: "Pengajuan Masuk", sub: t.created_at, state: "done" },
      {
        label: t.requires_validation
          ? `Verifikasi (${t.verifier_type})`
          : "Mode Auto-Approve",
        sub:
          st === "Menunggu Verifikasi"
            ? "Dalam antrean pemeriksaan"
            : st === "Silahkan Revisi"
            ? "Perlu perbaikan pemohon"
            : st === "Ditolak"
            ? "Ditolak verifikator"
            : "Terverifikasi",
        state:
          st === "Menunggu Verifikasi" || st === "Silahkan Revisi"
            ? "active"
            : st === "Ditolak"
            ? "err"
            : "done",
      },
      {
        label: "Penomoran & Arsip",
        sub: st === "Surat Terbit" ? t.nomor_surat_resmi : "Menunggu persetujuan",
        state: st === "Surat Terbit" ? "done" : st === "Ditolak" ? "err" : "idle",
      },
      {
        label: "Surat Terbit & QR",
        sub: st === "Surat Terbit" ? "Siap diunduh & dipindai" : "Belum diterbitkan",
        state: st === "Surat Terbit" ? "done" : "idle",
      },
    ];
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <FadeUp>
        <Card>
          <div className="space-y-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Tracking Status Pengajuan Surat
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Masukkan Nomor Ajuan atau Nomor Surat Resmi Anda untuk melacak status verifikasi dan penerbitan dokumen.
              </p>
            </div>

            <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <FileSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  className="pl-10"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Masukkan Nomor Ajuan atau Nomor Surat Resmi..."
                />
              </div>
              <Button type="submit" disabled={loading}>
                {loading ? "Mencari..." : "Lacak Surat"}
              </Button>
            </form>
          </div>
        </Card>
      </FadeUp>

      {tracking && (
        <FadeUp>
          <Card className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-lg font-extrabold text-slate-900">
                    {tracking.nama_surat}
                  </h2>
                  <StatusBadge status={tracking.status_surat} />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Ajuan: <b>{tracking.nomor_ajuan}</b> • Pemohon:{" "}
                  <b>{tracking.nama_pemohon}</b> ({tracking.nim_pemohon}) • Prodi:{" "}
                  {tracking.prodi_nama}
                </p>
              </div>
              {tracking.nomor_surat_resmi && (
                <div className="px-3.5 py-2 rounded-xl bg-brand-50 border border-brand-200 text-xs font-extrabold text-brand-800">
                  No. Resmi: {tracking.nomor_surat_resmi}
                </div>
              )}
            </div>

            {/* 4-Step Progress Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {getSteps(tracking).map((st, idx) => {
                const isDone = st.state === "done";
                const isAct = st.state === "active";
                const isErr = st.state === "err";
                return (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-2xl border ${
                      isDone
                        ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                        : isAct
                        ? "bg-brand-50 border-brand-300 text-brand-900"
                        : isErr
                        ? "bg-rose-50 border-rose-200 text-rose-900"
                        : "bg-slate-50 border-slate-200 text-slate-500"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : isErr ? (
                        <XCircle className="w-4 h-4 text-rose-600" />
                      ) : isAct ? (
                        <RotateCcw className="w-4 h-4 text-brand-600" />
                      ) : (
                        <Clock className="w-4 h-4 text-slate-400" />
                      )}
                      <span>
                        {idx + 1}. {st.label}
                      </span>
                    </div>
                    <div className="text-[11px] mt-1.5 opacity-85">{st.sub}</div>
                  </div>
                );
              })}
            </div>

            {tracking.catatan && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <b>Catatan Verifikator:</b> {tracking.catatan}
              </div>
            )}

            {tracking.status_surat === "Surat Terbit" && (
              <div className="flex flex-wrap gap-3 pt-2">
                {tracking.view_url && (
                  <Button
                    onClick={() => {
                      const u = new URL(tracking.view_url, window.location.origin);
                      navigate("surat", {
                        no: u.searchParams.get("no"),
                        sig: u.searchParams.get("sig"),
                      });
                    }}
                  >
                    <ExternalLink className="w-4 h-4" /> Buka View Surat HTML (QR)
                  </Button>
                )}
                {tracking.pdf_url && (
                  <a href={tracking.pdf_url} target="_blank" rel="noreferrer">
                    <Button variant="outline">
                      <Download className="w-4 h-4" /> Unduh PDF Resmi
                    </Button>
                  </a>
                )}
              </div>
            )}
          </Card>
        </FadeUp>
      )}
    </div>
  );
}
