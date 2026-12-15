import React from "react";
import { Loader2, Lock, RefreshCw, ShieldCheck, Wrench } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { AppProvider, useApp } from "./context/AppContext";
import Navbar from "./components/layout/Navbar";
import Footer from "./components/layout/Footer";
import ToastContainer from "./components/ui/ToastContainer";
import DynamicFormModal from "./components/surat/DynamicFormModal";
import EmailOutboxModal from "./components/surat/EmailOutboxModal";
import HomePage from "./pages/HomePage";
import TrackingPage from "./pages/TrackingPage";
import AuthPage from "./pages/AuthPage";
import MyHistoryPage from "./pages/MyHistoryPage";
import VerifierPage from "./pages/VerifierPage";
import AdminPage from "./pages/AdminPage";
import PublicSuratPage from "./pages/PublicSuratPage";

function MaintenanceView({ message, onReload, onAdminLogin, reloading }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F6FBFC]">
      <header className="bg-white/95 border-b border-slate-100 px-4 sm:px-6 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/images/logo_fitk.png"
              alt="Logo FITK UIN Jakarta"
              className="w-9 h-9 object-contain"
            />
            <div>
              <div className="text-sm font-extrabold tracking-tight text-slate-900">
                FITK <span className="text-brand-600">PERSURATAN</span>
              </div>
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                UIN Syarif Hidayatullah Jakarta
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
            <Wrench className="w-3.5 h-3.5" /> Mode Pemeliharaan
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-xl bg-white border border-slate-200/90 rounded-2xl shadow-soft p-6 sm:p-10 text-center space-y-5"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <Wrench className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-widest text-amber-600">
              Web Maintenance
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Portal Sedang Dalam Pemeliharaan
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto whitespace-pre-line">
              {message ||
                "Sistem sedang dalam pemeliharaan berkala untuk peningkatan layanan. Silakan coba kembali beberapa saat lagi."}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onReload}
              disabled={reloading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs sm:text-sm font-bold shadow-sm transition disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${reloading ? "animate-spin" : ""}`} />
              {reloading ? "Memeriksa Status..." : "Muat Ulang Halaman"}
            </button>
          </div>

          <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>© 2026 FITK UIN Syarif Hidayatullah Jakarta</span>
            <button
              type="button"
              onClick={onAdminLogin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-700 hover:text-brand-700 font-bold transition"
            >
              <Lock className="w-3.5 h-3.5" /> Akses Masuk Admin →
            </button>
          </div>
        </motion.div>
      </main>
    </div>
  );
}

function AppShell() {
  const {
    user,
    route,
    siteSettings,
    exitDevPreview,
    refreshPublicData,
    navigate,
    booting,
    authPending,
    apiBusy,
    toasts,
    removeToast,
  } = useApp();

  const isMaintenance = String(siteSettings?.maintenance_mode || "0") === "1";
  const isAdminLoggedIn = Boolean(user && user.role_code === "SUPERADMIN");
  const isDevBypass = Boolean(siteSettings?.dev_access_valid);
  const hasBypass = isAdminLoggedIn || isDevBypass;
  const allowDuringMaintenance = ["login", "reset-password", "surat"].includes(route.page);

  if (!booting && !authPending && isMaintenance && !hasBypass && !allowDuringMaintenance) {
    return (
      <>
        <MaintenanceView
          message={siteSettings?.maintenance_message}
          reloading={apiBusy}
          onReload={() => refreshPublicData(true).catch(() => {})}
          onAdminLogin={() => navigate("login")}
        />
        <ToastContainer toasts={toasts} onRemove={removeToast} />
      </>
    );
  }

  const renderPage = () => {
    if (booting || authPending) {
      return (
        <div className="max-w-7xl mx-auto px-4 py-20 flex flex-col items-center justify-center gap-3 text-center">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-600 shadow-sm">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <div className="text-sm font-bold text-slate-700">
            Memuat Portal Persuratan Mahasiswa FITK...
          </div>
          <div className="text-xs text-slate-400">
            Menyiapkan layanan surat &amp; data program studi
          </div>
        </div>
      );
    }

    if (route.page === "surat") return <PublicSuratPage />;
    if (route.page === "tracking") return <TrackingPage />;
    if (route.page === "login") return <AuthPage initialMode="login" />;
    if (route.page === "reset-password") return <AuthPage initialMode="reset" />;
    if (route.page === "my-history") {
      return user ? <MyHistoryPage /> : <AuthPage initialMode="login" />;
    }
    if (route.page === "verifier") {
      return user && ["VERIFIER_AKADEMIK", "VERIFIER_PRODI", "DOSEN", "SUPERADMIN"].includes(user.role_code) ? (
        <VerifierPage />
      ) : (
        <AuthPage initialMode="login" />
      );
    }
    if (route.page === "admin") {
      return user && user.role_code === "SUPERADMIN" ? <AdminPage /> : <AuthPage initialMode="login" />;
    }
    return <HomePage />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6FBFC] overflow-x-hidden">
      <AnimatePresence>
        {(apiBusy || booting) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed top-0 left-0 right-0 z-50 h-1 bg-brand-100 overflow-hidden pointer-events-none"
          >
            <motion.div
              className="h-full w-1/3 bg-gradient-to-r from-brand-500 via-cyan-400 to-brand-600 rounded-xl"
              animate={{ x: ["-100%", "350%"] }}
              transition={{ duration: 1.15, repeat: Infinity, ease: "easeInOut" }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {isMaintenance && hasBypass && (
        <div className="bg-amber-600 text-white px-4 py-2 text-xs font-bold">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {isDevBypass && !isAdminLoggedIn
                  ? "MODE PREVIEW DEV AKTIF — Pengunjung publik melihat halaman Maintenance, Anda dapat menguji hasil perbaikan di sini."
                  : "MODE MAINTENANCE AKTIF UNTUK PUBLIK — Anda masuk dengan akses Administrator (Superadmin)."}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {isAdminLoggedIn && route.page !== "admin" && (
                <button
                  type="button"
                  onClick={() => navigate("admin")}
                  className="px-2.5 py-1 rounded-lg bg-white text-amber-800 hover:bg-amber-50 font-extrabold text-[11px]"
                >
                  Kelola Maintenance
                </button>
              )}
              {isDevBypass && (
                <button
                  type="button"
                  onClick={exitDevPreview}
                  className="px-2.5 py-1 rounded-lg bg-amber-800/80 hover:bg-amber-900 text-white font-bold text-[11px]"
                >
                  Keluar Mode Dev
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <Navbar />
      <main className="flex-1">{renderPage()}</main>
      <Footer />

      <DynamicFormModal />
      <EmailOutboxModal />
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <AppShell />
      </AppProvider>
    </MotionConfig>
  );
}
