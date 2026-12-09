import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export default function ToastContainer({ toasts, onRemove }) {
  return (
    <div className="fixed bottom-5 right-5 z-[80] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      <AnimatePresence>
        {toasts.map((t) => {
          const isErr = t.type === "err";
          const isWarn = t.type === "warn";
          const style = isErr
            ? "bg-rose-900 text-white border-rose-700"
            : isWarn
            ? "bg-amber-900 text-white border-amber-700"
            : "bg-navy-900 text-white border-brand-600/40";
          const Icon = isErr ? AlertCircle : isWarn ? Info : CheckCircle2;
          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-2xl border shadow-xl text-sm font-medium ${style}`}
            >
              <Icon className="w-4 h-4 mt-0.5 shrink-0 text-brand-300" />
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                type="button"
                onClick={() => onRemove(t.id)}
                className="p-0.5 opacity-70 hover:opacity-100 rounded-lg"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
