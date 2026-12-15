import React, { useEffect, useState } from "react";
import { AlertTriangle, Eye, EyeOff, KeyRound, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { useApp } from "../context/AppContext";
import { apiRequest, setAuthToken } from "../lib/api";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { FieldLabel, Input, Select } from "../components/ui/Input";
import { FadeUp } from "../components/ui/Motion";

export default function AuthPage({ initialMode = "login" }) {
  const { masters, route, siteSettings, setUser, navigate, toast, refreshOutboxCount, setOutboxOpen } = useApp();
  const isMaintenancePublic =
    String(siteSettings?.maintenance_mode || "0") === "1" && !siteSettings?.dev_access_valid;
  const [mode, setMode] = useState(
    route.token ? "reset" : initialMode
  ); // login | register | forgot | reset
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [regForm, setRegForm] = useState({
    nama_lengkap: "",
    nim_nip: "",
    email: "",
    prodi_id: "",
    password: "",
  });
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetForm, setResetForm] = useState({ token: route.token || "", new_password: "" });
  const [showPwd, setShowPwd] = useState({ login: false, reg: false, reset: false });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (route.page === "reset-password" || (route.page === "login" && route.token)) {
      setMode("reset");
      setResetForm((p) => ({ ...p, token: route.token || p.token }));
    } else if (route.page === "login") {
      setMode("login");
    }
  }, [route]);

  const doLogin = async (email, password) => {
    setLoading(true);
    try {
      const res = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { email, password },
      });
      setAuthToken(res.token);
      setUser(res.user);
      toast(`Selamat datang, ${res.user.nama_lengkap}!`);
      if (res.user.role_code === "SUPERADMIN") navigate("admin");
      else if (["VERIFIER_AKADEMIK", "VERIFIER_PRODI", "DOSEN"].includes(res.user.role_code))
        navigate("verifier");
      else navigate("home");
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest("/api/auth/register", {
        method: "POST",
        body: {
          ...regForm,
          nama_lengkap: String(regForm.nama_lengkap || "").toUpperCase(),
          prodi_id: regForm.prodi_id ? parseInt(regForm.prodi_id, 10) : null,
        },
      });
      toast(res.message);
      await refreshOutboxCount();
      setLoginForm({ email: regForm.email, password: regForm.password });
      setMode("login");
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest("/api/auth/forgot-password", {
        method: "POST",
        body: { email: forgotEmail },
      });
      toast(res.message);
      await refreshOutboxCount();
      if (!import.meta.env.VITE_GAS_WEBAPP_URL) {
        setOutboxOpen(true);
      }
      setMode("reset");
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest("/api/auth/reset-password", {
        method: "POST",
        body: resetForm,
      });
      toast(res.message);
      setMode("login");
    } catch (err) {
      toast(err.message, "err");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {isMaintenancePublic && (
        <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-extrabold">Mode Pemeliharaan (Maintenance) Sedang Aktif</div>
              <div className="text-amber-800 mt-0.5">
                Pendaftaran dan login mahasiswa ditutup sementara. Halaman ini khusus untuk akses masuk Administrator (Superadmin).
              </div>
            </div>
          </div>
          <Button type="button" size="xs" variant="outline" onClick={() => navigate("home")}>
            ← Kembali ke Halaman Maintenance
          </Button>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <FadeUp className="lg:col-span-7">
          <Card>
            <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-3 mb-5">
              {[
                ["login", "Masuk Akun", LogIn],
                ["register", "Daftar Pengguna Umum", UserPlus],
                ["forgot", "Lupa / Reset Password", KeyRound],
              ].map(([k, lbl, Icon]) => {
                const active = mode === k || (k === "forgot" && mode === "reset");
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setMode(k)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                      active
                        ? "bg-brand-600 text-white"
                        : "bg-slate-50 text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {lbl}
                  </button>
                );
              })}
            </div>

            {mode === "login" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  doLogin(loginForm.email, loginForm.password);
                }}
                className="space-y-4"
              >
                <FieldLabel label="Email atau NIM" required>
                  <Input
                    value={loginForm.email}
                    onChange={(e) => setLoginForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="email@uinjkt.ac.id atau NIM"
                    required
                  />
                </FieldLabel>
                <FieldLabel label="Password" required>
                  <div className="relative">
                    <Input
                      type={showPwd.login ? "text" : "password"}
                      value={loginForm.password}
                      onChange={(e) => setLoginForm((p) => ({ ...p, password: e.target.value }))}
                      placeholder="Masukkan password"
                      className="pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((p) => ({ ...p, login: !p.login }))}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label="Lihat atau sembunyikan password"
                    >
                      {showPwd.login ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </FieldLabel>
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setMode("forgot")}
                    className="text-xs font-semibold text-brand-600 hover:underline"
                  >
                    Lupa password?
                  </button>
                  <Button type="submit" loading={loading}>
                    {loading ? "Memeriksa..." : "Masuk Aplikasi"}
                  </Button>
                </div>
              </form>
            )}

            {mode === "register" && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Pendaftaran akun manual akan diverifikasi terlebih dahulu oleh <b>Verifikator</b> sebelum akun aktif untuk login.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <FieldLabel label="Nama Lengkap (Otomatis Kapital)" required>
                    <Input
                      value={regForm.nama_lengkap}
                      onChange={(e) =>
                        setRegForm((p) => ({ ...p, nama_lengkap: e.target.value.toUpperCase() }))
                      }
                      placeholder="SITI RAHMAWATI"
                      required
                    />
                  </FieldLabel>
                  <FieldLabel label="NIM / NIP" required>
                    <Input
                      value={regForm.nim_nip}
                      onChange={(e) => setRegForm((p) => ({ ...p, nim_nip: e.target.value.trim() }))}
                      placeholder="1122018300001"
                      required
                    />
                  </FieldLabel>
                  <FieldLabel label="Email Aktif" required>
                    <Input
                      type="email"
                      value={regForm.email}
                      onChange={(e) => setRegForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="nama@mhs.uinjkt.ac.id"
                      required
                    />
                  </FieldLabel>
                  <FieldLabel label="Program Studi">
                    <Select
                      value={regForm.prodi_id}
                      onChange={(e) => setRegForm((p) => ({ ...p, prodi_id: e.target.value }))}
                    >
                      <option value="">-- Pilih Program Studi --</option>
                      {(masters.prodi || []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {[p.jenjang, p.nama_prodi].filter(Boolean).join(" - ")}
                        </option>
                      ))}
                    </Select>
                  </FieldLabel>
                </div>
                <FieldLabel label="Password Baru (minimal 6 karakter)" required>
                  <div className="relative">
                    <Input
                      type={showPwd.reg ? "text" : "password"}
                      minLength={6}
                      value={regForm.password}
                      onChange={(e) => setRegForm((p) => ({ ...p, password: e.target.value }))}
                      className="pr-10"
                      placeholder="Minimal 6 karakter"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((p) => ({ ...p, reg: !p.reg }))}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label="Lihat atau sembunyikan password"
                    >
                      {showPwd.reg ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </FieldLabel>
                <div className="flex justify-end">
                  <Button type="submit" loading={loading}>
                    {loading ? "Mendaftarkan..." : "Daftar Akun Baru"}
                  </Button>
                </div>
              </form>
            )}

            {mode === "forgot" && (
              <form onSubmit={handleForgot} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-100 text-xs text-brand-900">
                  Token atau tautan reset password akan dikirimkan ke alamat email akun Anda yang terdaftar.
                </div>
                <FieldLabel label="Email Akun Terdaftar" required>
                  <Input
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="mahasiswa@mhs.uinjkt.ac.id"
                    required
                  />
                </FieldLabel>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setMode("reset")}>
                    Sudah punya token?
                  </Button>
                  <Button type="submit" loading={loading}>
                    {loading ? "Mengirim..." : "Kirim Token Reset"}
                  </Button>
                </div>
              </form>
            )}

            {mode === "reset" && (
              <form onSubmit={handleReset} className="space-y-4">
                <FieldLabel label="Token Reset Password" required>
                  <Input
                    value={resetForm.token}
                    onChange={(e) => setResetForm((p) => ({ ...p, token: e.target.value }))}
                    placeholder="Tempel token dari email reset password"
                    required
                  />
                </FieldLabel>
                <FieldLabel label="Password Baru (minimal 6 karakter)" required>
                  <div className="relative">
                    <Input
                      type={showPwd.reset ? "text" : "password"}
                      minLength={6}
                      value={resetForm.new_password}
                      onChange={(e) => setResetForm((p) => ({ ...p, new_password: e.target.value }))}
                      className="pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((p) => ({ ...p, reset: !p.reset }))}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label="Lihat atau sembunyikan password"
                    >
                      {showPwd.reset ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </FieldLabel>
                <div className="flex justify-end">
                  <Button type="submit" loading={loading}>
                    {loading ? "Menyimpan..." : "Simpan Password Baru"}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </FadeUp>

        {/* Info Sidebar */}
        <FadeUp delay={0.1} className="lg:col-span-5">
          <Card className="bg-gradient-to-br from-[#effafd] to-white border-brand-200/70 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Panduan Akses Portal
                </h3>
                <p className="text-[11px] text-slate-500">
                  Otentikasi berbasis peran &amp; keamanan akun terpadu.
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
              <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                <div className="font-bold text-slate-900 mb-0.5">Pengguna Umum / Mahasiswa</div>
                Silakan buat akun mandiri melalui tab <b>Daftar Pengguna Umum</b>. Jika lupa kata sandi, gunakan tab <b>Lupa / Reset Password</b>.
              </div>
            </div>
          </Card>
        </FadeUp>
      </div>
    </div>
  );
}
