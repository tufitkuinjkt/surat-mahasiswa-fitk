import React from "react";

const fieldClass =
  "w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm leading-5 text-slate-800 placeholder:text-slate-400 transition focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50";

export function FieldLabel({ label, required, hint, children }) {
  const isTextHint = typeof hint === "string";
  return (
    <div className="space-y-1.5">
      {label && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 min-h-[18px]">
          <label className="block text-xs font-bold tracking-wide text-slate-700">
            {label}
            {required && <span className="text-rose-500 ml-1">*</span>}
          </label>
          {hint && !isTextHint && <div className="flex flex-wrap items-center gap-1">{hint}</div>}
        </div>
      )}
      {children}
      {hint && isTextHint && (
        <p className="text-[11px] leading-snug text-slate-500">{hint}</p>
      )}
    </div>
  );
}

export function Input({ className = "", ...props }) {
  return <input className={`${fieldClass} h-[42px] ${className}`} {...props} />;
}

export function Textarea({ className = "", rows = 3, ...props }) {
  return <textarea rows={rows} className={`${fieldClass} resize-y ${className}`} {...props} />;
}

export function Select({ className = "", children, ...props }) {
  return (
    <select className={`${fieldClass} h-[42px] cursor-pointer ${className}`} {...props}>
      {children}
    </select>
  );
}
