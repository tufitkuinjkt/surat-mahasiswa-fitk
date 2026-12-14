import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";

export function sortOptionsAlpha(list) {
  return [...new Set((list || []).map((x) => String(x || "").trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "id", { sensitivity: "base", numeric: true })
  );
}

export default function SearchableSelect({
  value = "",
  onChange,
  options = [],
  placeholder = "-- Pilih --",
  searchPlaceholder = "Ketik untuk mencari...",
  disabled = false,
  loading = false,
  loadingText = "Memuat data...",
  allowOther = false,
  otherLabel = "Lainnya (Ketik Sendiri)...",
  sortAlphabetically = true,
  fallbackSelectedOption = true,
  compact = false,
  className = "",
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 260, openUp: false });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);

  const normalizedOptions = useMemo(() => {
    const raw = (options || []).map((o) => String(o ?? "").trim()).filter(Boolean);
    const list = sortAlphabetically ? sortOptionsAlpha(raw) : [...new Set(raw)];
    if (
      fallbackSelectedOption &&
      value &&
      value !== "__OTHER__" &&
      !list.includes(String(value))
    ) {
      return [String(value), ...list];
    }
    return list;
  }, [options, sortAlphabetically, fallbackSelectedOption, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [normalizedOptions, query]);

  const updatePos = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estHeight = 290;
    const openUp = spaceBelow < estHeight && rect.top > estHeight;
    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 260) - 8)),
      width: Math.max(rect.width, compact ? 250 : rect.width),
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePos();
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    const onDocDown = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onScrollOrResize = () => updatePos();
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const displayLabel = loading
    ? loadingText
    : value === "__OTHER__"
    ? otherLabel
    : value || placeholder;

  const handleSelect = (val) => {
    onChange?.(val);
    setOpen(false);
    setQuery("");
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || loading}
        onClick={() => {
          if (!disabled && !loading) setOpen((v) => !v);
        }}
        className={`w-full flex items-center justify-between gap-2 bg-white border border-slate-200 text-left transition focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50 disabled:cursor-not-allowed ${
          compact ? "rounded-lg px-2.5 py-1.5 text-xs min-h-[34px]" : "rounded-xl px-3.5 py-2.5 text-sm h-[42px]"
        } ${value ? "text-slate-800" : "text-slate-400"} ${className}`}
      >
        <span className="truncate flex-1">{displayLabel}</span>
        <span className="flex items-center gap-1 shrink-0 text-slate-400">
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-600" />
          ) : (
            <>
              {value && !disabled && (
                <span
                  role="button"
                  tabIndex={-1}
                  title="Kosongkan pilihan"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange?.("");
                  }}
                  className="p-0.5 hover:text-rose-500 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </span>
              )}
              <ChevronDown
                className={`w-4 h-4 transition-transform ${open ? "rotate-180 text-brand-600" : ""}`}
              />
            </>
          )}
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUp ? "translateY(-100%)" : "none",
              zIndex: 9999,
            }}
            className="bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="p-2 border-b border-slate-100 bg-slate-50/70">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (filtered.length > 0) handleSelect(filtered[0]);
                    }
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-brand-500"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute right-2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">
                  Tidak ditemukan hasil untuk "{query}"
                </div>
              ) : (
                filtered.map((opt) => {
                  const selected = String(value) === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleSelect(opt)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition ${
                        selected
                          ? "bg-brand-50 text-brand-700 font-bold"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span className="break-words">{opt}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" />}
                    </button>
                  );
                })
              )}

              {allowOther && (
                <button
                  type="button"
                  onClick={() => handleSelect("__OTHER__")}
                  className={`w-full px-3 py-2 text-left text-xs border-t border-slate-100 flex items-center justify-between gap-2 transition ${
                    value === "__OTHER__"
                      ? "bg-brand-50 text-brand-700 font-bold"
                      : "text-brand-700 hover:bg-brand-50/50 font-semibold"
                  }`}
                >
                  <span>{otherLabel}</span>
                  {value === "__OTHER__" && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" />}
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
