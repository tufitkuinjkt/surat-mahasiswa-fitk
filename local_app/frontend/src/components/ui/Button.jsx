import React from "react";
import { motion } from "framer-motion";

const VARIANT_CLASSES = {
  primary:
    "bg-gradient-to-r from-brand-600 to-brand-500 text-white shadow-glow hover:from-brand-700 hover:to-brand-600 border border-transparent",
  secondary:
    "bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100",
  outline:
    "bg-white text-slate-700 border border-slate-200 hover:border-brand-400 hover:text-brand-700 hover:bg-brand-50/40",
  success:
    "bg-emerald-600 text-white hover:bg-emerald-700 border border-transparent shadow-sm",
  warning:
    "bg-amber-500 text-white hover:bg-amber-600 border border-transparent shadow-sm",
  danger:
    "bg-rose-600 text-white hover:bg-rose-700 border border-transparent shadow-sm",
  ghost:
    "bg-transparent text-slate-600 hover:bg-slate-100 border border-transparent",
};

const SIZE_CLASSES = {
  xs: "px-2.5 py-1.5 text-xs gap-1.5 rounded-lg",
  sm: "px-3.5 py-2 text-xs gap-1.5 rounded-xl",
  md: "px-5 py-2.5 text-sm gap-2 rounded-2xl",
  lg: "px-6 py-3 text-sm sm:text-base gap-2.5 rounded-2xl",
};

export default function Button({
  children,
  variant = "primary",
  size = "md",
  className = "",
  type = "button",
  disabled = false,
  onClick,
  ...props
}) {
  return (
    <motion.button
      whileHover={disabled ? undefined : { y: -1 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center font-semibold transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-brand-500/30 disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary} ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${className}`}
      {...props}
    >
      {children}
    </motion.button>
  );
}
