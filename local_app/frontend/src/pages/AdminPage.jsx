import React, { useState } from "react";
import { Database, FileSliders, FolderKanban, Shield, UserCheck } from "lucide-react";
import AdminOverviewTab from "../components/admin/AdminOverviewTab";
import AdminRolesUsersTab from "../components/admin/AdminRolesUsersTab";
import AdminCustomDbTab from "../components/admin/AdminCustomDbTab";
import AdminCustomFormTab from "../components/admin/AdminCustomFormTab";
import VerifierPage from "./VerifierPage";
import { FadeUp } from "../components/ui/Motion";

const TABS = [
  { key: "overview", label: "Ringkasan, Nomor Induk & Drive", icon: FolderKanban },
  { key: "roles_users", label: "1. Role & Pengguna", icon: Shield },
  { key: "verifier_mirror", label: "2. Verifikator", icon: UserCheck },
  { key: "custom_db", label: "3. Custom Database", icon: Database },
  { key: "custom_form", label: "4. Custom Form & Surat", icon: FileSliders },
];

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState("overview");

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-2 shadow-sm flex flex-wrap gap-1.5">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition ${
                active
                  ? "bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-sm"
                  : "text-slate-600 hover:bg-brand-50 hover:text-brand-700"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <FadeUp key={activeTab}>
        {activeTab === "overview" && <AdminOverviewTab />}
        {activeTab === "roles_users" && <AdminRolesUsersTab />}
        {activeTab === "verifier_mirror" && <VerifierPage embedded />}
        {activeTab === "custom_db" && <AdminCustomDbTab />}
        {activeTab === "custom_form" && <AdminCustomFormTab />}
      </FadeUp>
    </div>
  );
}
