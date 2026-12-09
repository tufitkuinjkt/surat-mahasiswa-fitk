import React from "react";
import { MotionConfig } from "framer-motion";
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
  const { user, route, booting, toasts, removeToast } = useApp();

  const renderPage = () => {
    if (booting) {
      return (
        <div className="max-w-7xl mx-auto px-4 py-16 text-center text-sm font-semibold text-slate-500">
          Memuat Portal Persuratan Digital FITK...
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
      return user && ["VERIFIER_AKADEMIK", "VERIFIER_PRODI", "SUPERADMIN"].includes(user.role_code) ? (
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
