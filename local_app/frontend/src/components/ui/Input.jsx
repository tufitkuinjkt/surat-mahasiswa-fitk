import React from "react";

const fieldClass =
  "w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 transition focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50";

export function FieldLabel({ label, required, hint, children }) {
  return (
    <div className="space-y-1.5">
      {label && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label className="block text-xs font-bold tracking-wide text-slate-700">
            {label}
            {required && <span className="text-rose-500 ml-1">*</span>}
          </label>
          {hint && <div className="flex flex-wrap items-center gap-1">{hint}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export function Input({ className = "", ...props }) {
  return <input className={`${fieldClass} ${className}`} {...props} />;
}

export function Textarea({ className = "", rows = 3, ...props }) {
  return <textarea rows={rows} className={`${fieldClass} resize-y ${className}`} {...props} />;
}

export function Select({ className = "", children, ...props }) {
  return (
    <select className={`${fieldClass} cursor-pointer ${className}`} {...props}>
      {children}
    </select>
  );
}
