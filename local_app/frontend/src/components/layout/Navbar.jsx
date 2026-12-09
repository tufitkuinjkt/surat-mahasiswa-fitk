import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  FileSearch,
  History,
  Home,
  LogOut,
  Mail,
  Menu,
  ShieldCheck,
  Sliders,
  UserCheck,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import Button from "../ui/Button";

export default function Navbar() {
  const { user, route, navigate, logout, outboxCount, setOutboxOpen } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { key: "home", label: "Beranda", icon: Home, show: true },
    { key: "tracking", label: "Tracking Surat", icon: FileSearch, show: true },
    { key: "my-history", label: "Riwayat Saya", icon: History, show: Boolean(user) },
    {
      key: "verifier",
      label: "Verifikator",
      icon: UserCheck,
      show: Boolean(user && ["VERIFIER_AKADEMIK", "VERIFIER_PRODI", "SUPERADMIN"].includes(user.role_code)),
    },
    {
      key: "admin",
      label: "Superadmin",
      icon: Sliders,
      show: Boolean(user && user.role_code === "SUPERADMIN"),
    },
  ].filter((x) => x.show);

  const handleNav = (key) => {
    setMobileOpen(false);
    navigate(key);
  };

  return (
    <header className="no-print sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-slate-200/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <button
          type="button"
          onClick={() => handleNav("home")}
          className="flex items-center gap-2.5 sm:gap-3 text-left group focus:outline-none min-w-0"
        >
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white border border-brand-200 p-1 shadow-sm flex items-center justify-center shrink-0">
            <img
              src="/images/uin_logo.png"
              alt="Logo UIN FITK"
              className="w-full h-full object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          </div>
          <div className="leading-tight min-w-0">
            <div className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 group-hover:text-brand-700 transition-colors truncate">
              FITK <span className="text-brand-600">PERSURATAN</span>
            </div>
            <div className="hidden sm:block text-[10px] font-semibold tracking-wider text-slate-500 uppercase truncate">
              UIN Syarif Hidayatullah Jakarta
            </div>
          </div>
        </button>

        {/* Center Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = route.page === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleNav(item.key)}
                className={`relative px-3.5 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors ${
                  active
                    ? "text-brand-700 bg-brand-50"
                    : "text-slate-600 hover:text-brand-700 hover:bg-slate-50"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="hidden md:flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setOutboxOpen(true)}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 hover:bg-brand-50 text-slate-700 hover:text-brand-700 border border-slate-200/80 transition"
            title="Simulasi Kotak Masuk Email Notifikasi"
          >
            <Mail className="w-4 h-4 text-brand-600" />
            <span>Email</span>
            <span className="px-1.5 py-0.5 rounded-lg bg-brand-600 text-white text-[10px] font-bold">
              {outboxCount}
            </span>
          </button>

          {user ? (
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="text-right hidden xl:block leading-tight">
                <div className="text-xs font-bold text-slate-900 max-w-[160px] truncate">
                  {user.nama_lengkap}
                </div>
                <div className="text-[10px] font-semibold text-brand-600 flex items-center justify-end gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  {user.role_code}
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={logout}>
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => handleNav("login")}>
              <span>Masuk / Daftar</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>

        {/* Mobile Menu Trigger */}
        <div className="flex lg:hidden items-center gap-2">
          <button
            type="button"
            onClick={() => setOutboxOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-brand-50 text-brand-700 border border-brand-200"
          >
            <Mail className="w-4 h-4" />
            <span>{outboxCount}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="lg:hidden overflow-hidden border-t border-slate-100 bg-white"
          >
            <div className="px-4 py-3 space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = route.page === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleNav(item.key)}
                    className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold ${
                      active ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                {user ? (
                  <>
                    <div className="text-xs">
                      <div className="font-bold text-slate-900">{user.nama_lengkap}</div>
                      <div className="text-brand-600 font-semibold">{user.role_code}</div>
                    </div>
                    <Button variant="outline" size="sm" onClick={logout}>
                      Keluar
                    </Button>
                  </>
                ) : (
                  <Button className="w-full" size="sm" onClick={() => handleNav("login")}>
                    Masuk / Daftar Akun
                  </Button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
