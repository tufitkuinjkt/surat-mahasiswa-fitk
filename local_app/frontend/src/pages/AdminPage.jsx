import React, { useEffect, useState } from "react";
import {
  Database,
  DatabaseBackup,
  FileSliders,
  FolderKanban,
  Menu,
  Settings,
  Shield,
  UserCheck,
  X,
} from "lucide-react";
import AdminOverviewTab from "../components/admin/AdminOverviewTab";
import AdminRolesUsersTab from "../components/admin/AdminRolesUsersTab";
import AdminCustomDbTab from "../components/admin/AdminCustomDbTab";
import AdminCustomFormTab from "../components/admin/AdminCustomFormTab";
import AdminSettingsTab from "../components/admin/AdminSettingsTab";
import AdminBackupTab from "../components/admin/AdminBackupTab";
import VerifierPage from "./VerifierPage";
import { FadeUp } from "../components/ui/Motion";

const MENU_ITEMS = [
  { key: "overview", label: "Ringkasan & Nomor Induk", icon: FolderKanban },
  { key: "roles_users", label: "Role & Pengguna", icon: Shield },
  { key: "verifier_mirror", label: "Verifikator", icon: UserCheck },
  { key: "custom_db", label: "Custom Database", icon: Database },
  { key: "custom_form", label: "Custom Form & Surat", icon: FileSliders },
  { key: "settings", label: "Pengaturan Sistem", icon: Settings },
  { key: "backup_restore", label: "Backup & Restore", icon: DatabaseBackup },
];

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState(() => {
    const sp = new URLSearchParams(window.location.search);
    const fromUrl = sp.get("tab");
    const fromStore = sessionStorage.getItem("fitk_admin_tab");
    const chosen = fromUrl || fromStore || "overview";
    return MENU_ITEMS.some((m) => m.key === chosen) ? chosen : "overview";
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeItem = MENU_ITEMS.find((m) => m.key === activeTab) || MENU_ITEMS[0];

  useEffect(() => {
    try {
      sessionStorage.setItem("fitk_admin_tab", activeTab);
      const url = new URL(window.location.href);
      if (url.searchParams.get("page") === "admin") {
        url.searchParams.set("tab", activeTab);
        window.history.replaceState({}, "", url);
      }
    } catch (_) {}
  }, [activeTab]);

  const handleSelect = (key) => {
    setActiveTab(key);
    setMobileMenuOpen(false);
  };

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      {/* Mobile Sidebar Bar */}
      <div className="lg:hidden mb-4 bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-sm flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <activeItem.icon className="w-4 h-4 text-brand-600" />
          <span className="text-sm font-extrabold text-slate-900">{activeItem.label}</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="px-3 py-1.5 rounded-xl bg-brand-50 text-brand-700 text-xs font-bold flex items-center gap-1.5"
        >
          {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          <span>Menu Admin</span>
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Sidebar Navigation */}
        <aside
          className={`w-full lg:w-56 xl:w-60 shrink-0 lg:sticky lg:top-24 bg-white rounded-2xl border border-slate-200/90 p-3 shadow-card space-y-1.5 ${
            mobileMenuOpen ? "block" : "hidden lg:block"
          }`}
        >
          <div className="px-3 py-2 mb-1 border-b border-slate-100">
            <div className="text-[10px] font-bold uppercase tracking-widest text-brand-600">
              Panel Superadmin
            </div>
            <div className="text-xs font-extrabold text-slate-900 mt-0.5">
              Navigasi Manajemen
            </div>
          </div>

          {MENU_ITEMS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => handleSelect(t.key)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2.5 text-left transition ${
                  active
                    ? "bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-sm"
                    : "text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Panel Content */}
        <div className="flex-1 min-w-0 w-full">
          <FadeUp key={activeTab}>
            {activeTab === "overview" && <AdminOverviewTab onOpenSettings={() => handleSelect("settings")} />}
            {activeTab === "roles_users" && <AdminRolesUsersTab />}
            {activeTab === "verifier_mirror" && <VerifierPage embedded />}
            {activeTab === "custom_db" && <AdminCustomDbTab />}
            {activeTab === "custom_form" && <AdminCustomFormTab />}
            {activeTab === "settings" && <AdminSettingsTab />}
            {activeTab === "backup_restore" && <AdminBackupTab />}
          </FadeUp>
        </div>
      </div>
    </div>
  );
}
