import React from "react";
import { Loader2 } from "lucide-react";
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

function AppShell() {
  const { user, route, booting, authPending, apiBusy, toasts, removeToast } = useApp();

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
