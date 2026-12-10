import React, { useEffect, useRef, useState } from "react";
import { Check, Eye, Loader2, ShieldCheck, UserCheck, Users, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Badge, { StatusBadge } from "../components/ui/Badge";
import { FadeUp } from "../components/ui/Motion";
import VerifyDetailModal from "../components/surat/VerifyDetailModal";

let _VERIF_QUEUE_CACHE = null;
let _VERIF_USERS_CACHE = null;

export default function VerifierPage({ embedded = false }) {
  const { user, toast, refreshOutboxCount, refreshPublicData } = useApp();
  const canVerifyUsers = ["SUPERADMIN", "VERIFIER_AKADEMIK"].includes(user?.role_code);

  const [section, setSection] = useState(() => sessionStorage.getItem("fitk_verifier_section") || "surat"); // surat | users
  useEffect(() => {
    try {
      sessionStorage.setItem("fitk_verifier_section", section);
    } catch (_) {}
  }, [section]);
  const [queue, setQueue] = useState(() =>
    _VERIF_QUEUE_CACHE?.uid === user?.id ? _VERIF_QUEUE_CACHE.rows : []
  );
  const [filter, setFilter] = useState("Menunggu Verifikasi");
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(() => _VERIF_QUEUE_CACHE?.uid !== user?.id);

  const [pendingUsers, setPendingUsers] = useState(() =>
    _VERIF_USERS_CACHE?.uid === user?.id ? _VERIF_USERS_CACHE.users : []
  );
  const [pendingUserCnt, setPendingUserCnt] = useState(() =>
    _VERIF_USERS_CACHE?.uid === user?.id ? _VERIF_USERS_CACHE.pending : 0
  );
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [actingUserId, setActingUserId] = useState(null);
  const inFlightRef = useRef(false);

  const loadQueue = async (silent = false) => {
    const hasWarm = _VERIF_QUEUE_CACHE?.uid === user?.id;
    if (!silent && !hasWarm) setLoading(true);
    try {
      const d = await apiRequest("/api/verifier/queue", { silent: silent || hasWarm });
      const rows = d.queue || [];
      _VERIF_QUEUE_CACHE = { uid: user?.id, rows };
      setQueue(rows);
    } catch (err) {
      if (!silent) toast(err.message, "err");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const loadUsers = async (silent = false) => {
    if (!canVerifyUsers) return;
    const hasWarm = _VERIF_USERS_CACHE?.uid === user?.id;
    if (!silent && !hasWarm) setLoadingUsers(true);
    try {
      const d = await apiRequest("/api/verifier/users", { silent: silent || hasWarm });
      const uList = d.users || [];
      const pCnt = Number(d.pending_count || 0);
      _VERIF_USERS_CACHE = { uid: user?.id, users: uList, pending: pCnt };
      setPendingUsers(uList);
      setPendingUserCnt(pCnt);
    } catch (err) {
      if (!silent) toast(err.message, "err");
    } finally {
      if (!silent) setLoadingUsers(false);
    }
  };

  useEffect(() => {
    loadQueue(_VERIF_QUEUE_CACHE?.uid === user?.id);
    if (canVerifyUsers) loadUsers(_VERIF_USERS_CACHE?.uid === user?.id);
  }, [canVerifyUsers, user?.id]);

  useEffect(() => {
    const id = setInterval(async () => {
      if (document.visibilityState === "visible" && !selected && actingUserId === null && !inFlightRef.current) {
        inFlightRef.current = true;
        try {
          if (section === "users" && canVerifyUsers) await loadUsers(true);
          else await loadQueue(true);
        } finally {
          inFlightRef.current = false;
        }
      }
    }, 20000);
    return () => clearInterval(id);
  }, [canVerifyUsers, section, selected, actingUserId]);

  const handleUserDecision = async (uItem, decision) => {
    let catatan = "";
    if (decision === "REJECT") {
      catatan = window.prompt(`Alasan penolakan akun ${uItem.nama_lengkap}:`, "Data NIM/NIP tidak sesuai") || "";
    }
    setActingUserId(uItem.id);
    try {
      const res = await apiRequest("/api/verifier/users/decide", {
        method: "POST",
        body: { user_id: uItem.id, decision, catatan },
      });
      toast(res.message);
      await Promise.all([loadUsers(), refreshOutboxCount(), refreshPublicData(true)]);
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setActingUserId(null);
    }
  };

  const counts = {
    "Menunggu Verifikasi": queue.filter((x) => x.status_surat === "Menunggu Verifikasi").length,
    "Silahkan Revisi": queue.filter((x) => x.status_surat === "Silahkan Revisi").length,
    Ditolak: queue.filter((x) => x.status_surat === "Ditolak").length,
    "Surat Terbit": queue.filter((x) => x.status_surat === "Surat Terbit").length,
    Semua: queue.length,
  };

  const filtered = filter === "Semua" ? queue : queue.filter((x) => x.status_surat === filter);

  const scopeDesc =
    user?.role_code === "VERIFIER_AKADEMIK"
      ? "Verifikator Tim Akademik FITK (Surat Fakultas & Verifikasi Akun)"
      : user?.role_code === "VERIFIER_PRODI"
      ? `Verifikator Program Studi: ${user.nama_prodi || "Prodi Binaan"}`
      : user?.role_code === "DOSEN"
      ? `Dosen / Verifikator (${user.nama_prodi || "Seluruh Program Studi"})`
      : "Superadmin — Seluruh Antrean Verifikasi";

  const content = (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Laman Verifikasi</h2>
            <p className="text-xs text-slate-500">
              Scope Aktif: <b className="text-slate-700">{scopeDesc}</b>
            </p>
          </div>
        </div>

        {canVerifyUsers && (
          <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setSection("surat")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                section === "surat" ? "bg-white text-brand-700 shadow-sm" : "text-slate-600"
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Antrean Surat ({counts["Menunggu Verifikasi"]})
            </button>
            <button
              type="button"
              onClick={() => setSection("users")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                section === "users" ? "bg-white text-brand-700 shadow-sm" : "text-slate-600"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Verifikasi Akun Pendaftar ({pendingUserCnt})
            </button>
          </div>
        )}
      </div>

      {section === "surat" ? (
        <>
          {/* Filter Tabs */}
          <div className="flex flex-wrap gap-2 pb-3 mb-5 border-b border-slate-100">
            {Object.entries(counts).map(([k, cnt]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  filter === k
                    ? "bg-brand-600 text-white shadow-sm"
                    : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                }`}
              >
                {k} ({cnt})
              </button>
            ))}
          </div>

          {/* Queue Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-4 py-3">Nomor Ajuan</th>
                  <th className="px-4 py-3">Pemohon &amp; Prodi</th>
                  <th className="px-4 py-3">Jenis Surat</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      <div className="inline-flex items-center gap-2 font-semibold">
                        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                        Memuat antrean verifikasi...
                      </div>
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Tidak ada data pengajuan pada status ini.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-extrabold text-slate-900">{s.nomor_ajuan}</div>
                        <div className="text-[11px] text-slate-400">{s.created_at}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{s.nama_pemohon}</div>
                        <div className="text-[11px] text-slate-500">
                          NIM: {s.nim_pemohon} • {s.prodi_nama}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{s.nama_surat}</div>
                        <Badge tone="slate" className="mt-1">
                          {s.verifier_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        <StatusBadge status={s.status_surat} />
                        {s.nomor_surat_resmi && (
                          <div className="text-[11px] font-semibold text-slate-500">
                            {s.nomor_surat_resmi}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="xs" onClick={() => setSelected(s)}>
                          <Eye className="w-3.5 h-3.5" />
                          {s.status_surat === "Menunggu Verifikasi"
                            ? "Periksa & Verifikasi"
                            : "Lihat Detail"}
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <VerifyDetailModal
            submission={selected}
            onClose={() => setSelected(null)}
            onDone={loadQueue}
          />
        </>
      ) : (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-100 text-xs text-brand-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-brand-600 shrink-0" />
            <span>
              Verifikasi pendaftar manual memastikan NIM/NIP &amp; Program Studi mahasiswa valid sebelum dapat masuk aplikasi.
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-4 py-3">Nama &amp; Email</th>
                  <th className="px-4 py-3">NIM / NIP</th>
                  <th className="px-4 py-3">Program Studi</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi Verifikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingUsers ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      <div className="inline-flex items-center gap-2 font-semibold">
                        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                        Memuat daftar pendaftar...
                      </div>
                    </td>
                  </tr>
                ) : pendingUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Belum ada pendaftar akun manual.
                    </td>
                  </tr>
                ) : (
                  pendingUsers.map((uRow) => (
                    <tr key={uRow.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{uRow.nama_lengkap}</div>
                        <div className="text-[11px] text-slate-500">{uRow.email}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {uRow.nim_nip || "-"}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {[uRow.jenjang || uRow.prodi_jenjang, uRow.nama_prodi]
                          .filter(Boolean)
                          .join(" - ") || "-"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            uRow.status === "ACTIVE"
                              ? "green"
                              : uRow.status === "PENDING"
                              ? "amber"
                              : "rose"
                          }
                        >
                          {uRow.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {uRow.status === "PENDING" ? (
                          <div className="inline-flex gap-1.5">
                            <Button
                              variant="success"
                              size="xs"
                              loading={actingUserId === uRow.id}
                              onClick={() => handleUserDecision(uRow, "APPROVE")}
                            >
                              <Check className="w-3.5 h-3.5" /> Setujui
                            </Button>
                            <Button
                              variant="danger"
                              size="xs"
                              loading={actingUserId === uRow.id}
                              onClick={() => handleUserDecision(uRow, "REJECT")}
                            >
                              <X className="w-3.5 h-3.5" /> Tolak
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Sudah diproses</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );

  if (embedded) return content;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <FadeUp>{content}</FadeUp>
    </div>
  );
}
