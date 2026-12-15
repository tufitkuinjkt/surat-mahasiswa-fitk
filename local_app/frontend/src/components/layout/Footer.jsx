import React from "react";
import { useApp } from "../../context/AppContext";

export default function Footer() {
  const { siteSettings } = useApp();
  const copyrightText =
    siteSettings?.footer_copyright ||
    "© Copyright 2026 | FITK UIN Syarif Hidayatullah Jakarta x Sulthan Hadist";
  return (
    <footer className="no-print bg-navy-950 text-slate-300 mt-16 border-t border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 text-center text-xs text-slate-400">
        <span className="font-semibold text-white">{copyrightText}</span>
      </div>
    </footer>
  );
}
