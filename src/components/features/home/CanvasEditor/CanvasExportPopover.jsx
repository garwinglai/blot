"use client";

import { useEffect, useRef } from "react";

function CheckerIcon() {
  return (
    <div
      className="w-5 h-5 rounded border border-slate/20"
      style={{
        backgroundImage:
          "linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%)",
        backgroundSize: "8px 8px",
        backgroundPosition: "0 0, 0 4px, 4px -4px, -4px 0",
      }}
    />
  );
}

export default function CanvasExportPopover({ isOpen, onClose, onSelect, actionLabel }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const handle = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const handleKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", handle);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handle);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const options = [
    { label: "With background", withBg: true, icon: <div className="w-5 h-5 rounded border border-slate/20 bg-white" /> },
    { label: "Transparent", withBg: false, icon: <CheckerIcon /> },
  ];

  return (
    <div ref={ref} className="absolute left-full ml-2 top-0 z-50 bg-paper border border-slate/20 rounded-xl shadow-lg py-1 min-w-[170px]">
      <p className="px-3 py-1.5 text-[11px] font-medium text-slate uppercase tracking-wide">{actionLabel}</p>
      {options.map((opt) => (
        <button
          key={opt.label}
          type="button"
          onClick={() => { onSelect(opt.withBg); onClose(); }}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-ink hover:bg-slate/5 transition-colors"
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  );
}
