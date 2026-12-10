import React, { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, History, Plus, RotateCcw } from "lucide-react";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { StatusBadge } from "../components/ui/Badge";
import { FadeUp } from "../components/ui/Motion";

let _MINE_HISTORY_CACHE = null;

export default function MyHistoryPage() {
  const { user, letters, openLetterForm, formModalState, navigate } = useApp();
  const [rows, setRows] = useState(() =>
    _MINE_HISTORY_CACHE?.uid === user?.id ? _MINE_HISTORY_CACHE.rows : []
  );
  const [loading, setLoading] = useState(() => _MINE_HISTORY_CACHE?.uid !== user?.id);
  const inFlightRef = useRef(false);

  const loadMine = async (silent = false) => {
    if (inFlightRef.current && silent) return;
    inFlightRef.current = true;
    const hasWarm = _MINE_HISTORY_CACHE?.uid === user?.id;
    if (!silent && !hasWarm) setLoading(true);
    try {
      const d = await apiRequest("/api/submissions/mine", { silent: silent || hasWarm });
      const list = d.submissions || [];
      _MINE_HISTORY_CACHE = { uid: user?.id, rows: list };
      setRows(list);
    } finally {
      inFlightRef.current = false;
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadMine(_MINE_HISTORY_CACHE?.uid === user?.id);
  }, [user?.id]);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && !formModalState?.open) {
        loadMine(true).catch(() => {});
      }
    }, 25000);
    return () => clearInterval(id);
  }, [formModalState?.open]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <FadeUp>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
                <History className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Riwayat Pengajuan Surat Saya
                </h1>
                <p className="text-xs text-slate-500">
                  Pantau status verifikasi, unggah perbaikan jika diminta revisi, atau unduh PDF resmi.
                </p>
              </div>
            </div>
            <Button size="sm" onClick={() => navigate("home")}>
              <Plus className="w-4 h-4" /> Ajukan Surat Baru
            </Button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-4 py-3">Nomor Ajuan</th>
                  <th className="px-4 py-3">Jenis Surat</th>
                  <th className="px-4 py-3">Status &amp; Nomor Resmi</th>
                  <th className="px-4 py-3">Catatan Verifikator</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Memuat riwayat pengajuan...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Belum ada pengajuan surat pada akun Anda.
                    </td>
                  </tr>
                ) : (
                  rows.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-extrabold text-slate-900">{s.nomor_ajuan}</div>
                        <div className="text-[11px] text-slate-400">{s.created_at}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{s.nama_surat}</td>
                      <td className="px-4 py-3 space-y-1">
                        <StatusBadge status={s.status_surat} />
                        {s.nomor_surat_resmi && (
                          <div className="text-[11px] font-semibold text-slate-600">
                            {s.nomor_surat_resmi}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs">{s.catatan || "-"}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {s.status_surat === "Silahkan Revisi" && (
                            <Button
                              size="xs"
                              variant="warning"
                              onClick={() => {
                                const lt = letters.find((l) => l.id === s.letter_id);
                                if (lt) openLetterForm(lt, s);
                              }}
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Revisi &amp; Kirim Ulang
                            </Button>
                          )}
                          {s.view_url && (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => {
                                const u = new URL(s.view_url, window.location.origin);
                                navigate("surat", {
                                  no: u.searchParams.get("no"),
                                  sig: u.searchParams.get("sig"),
                                });
                              }}
                            >
                              <ExternalLink className="w-3.5 h-3.5" /> View Surat
                            </Button>
                          )}
                          {s.pdf_url && (
                            <a href={s.pdf_url} target="_blank" rel="noreferrer">
                              <Button size="xs" variant="outline">
                                <Download className="w-3.5 h-3.5" /> PDF
                              </Button>
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </FadeUp>
    </div>
  );
}
