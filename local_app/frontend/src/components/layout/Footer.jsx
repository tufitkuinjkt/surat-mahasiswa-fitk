import React from "react";
import { Globe, Mail, MapPin, Phone } from "lucide-react";

export default function Footer() {
  const items = [
    { icon: MapPin, label: "Ciputat, Tangerang Selatan, Banten" },
    { icon: Phone, label: "(021) 740-1925 • Layanan TU FITK" },
    { icon: Mail, label: "fitk@apps.uinjkt.ac.id" },
    { icon: Globe, label: "fitk.uinjkt.ac.id" },
  ];

  return (
    <footer className="no-print mt-16 bg-navy-900 text-slate-200 border-t border-navy-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-700/60">
          {items.map((it, idx) => {
            const Icon = it.icon;
            return (
              <div
                key={idx}
                className="flex items-center gap-3 pt-3 sm:pt-0 lg:px-5 first:pl-0"
              >
                <div className="w-9 h-9 rounded-xl bg-brand-600/20 text-brand-300 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs sm:text-sm font-medium text-slate-200 truncate">
                  {it.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="bg-navy-950 border-t border-slate-800/80 py-3.5 px-4 text-center text-xs text-slate-400">
        <span className="font-semibold text-slate-300">
          Persuratan Digital FITK UIN Jakarta
        </span>{" "}
        <span className="mx-2 text-brand-500">|</span>
        <span>Layanan Akademik Cepat, Terverifikasi QR &amp; Terarsip Otomatis</span>
      </div>
    </footer>
  );
}
