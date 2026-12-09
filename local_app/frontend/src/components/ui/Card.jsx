import React from "react";
import { motion } from "framer-motion";

export default function Card({
  children,
  className = "",
  hoverable = false,
  padding = "p-5 sm:p-6",
  onClick,
  style,
}) {
  const baseClass = `bg-white border border-slate-200/80 rounded-2xl shadow-card ${padding} ${
    onClick ? "cursor-pointer" : ""
  } ${className}`;

  if (hoverable) {
    return (
      <motion.div
        whileHover={{ y: -4, boxShadow: "0 18px 38px -12px rgba(13, 148, 158, 0.16)" }}
        transition={{ type: "spring", stiffness: 320, damping: 24 }}
        onClick={onClick}
        style={style}
        className={baseClass}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <div onClick={onClick} style={style} className={baseClass}>
      {children}
    </div>
  );
}
