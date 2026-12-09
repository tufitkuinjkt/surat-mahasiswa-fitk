import React from "react";
import { motion } from "framer-motion";

export default function StatsStrip({ items = [] }) {
  const gridCols =
    items.length === 3
      ? "grid-cols-1 sm:grid-cols-3 lg:grid-cols-3"
      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";

  return (
    <motion.div
      initial={{ opacity: 0.92, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="bg-white rounded-2xl border border-slate-100 shadow-soft px-4 py-4 sm:px-6 sm:py-5"
    >
      <div className={`grid ${gridCols} gap-3 sm:gap-4 lg:gap-0 lg:divide-x divide-slate-100`}>
        {items.map((item, idx) => {
          const Icon = item.icon;
          return (
            <div
              key={idx}
              className="flex items-center gap-3.5 px-2 sm:px-3 py-2 lg:py-1 lg:first:pl-1"
            >
              <div className="w-11 h-11 shrink-0 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-100">
                {Icon && <Icon className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
                  {item.value}
                </div>
                <div className="text-xs font-medium text-slate-500 truncate">
                  {item.label}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}
