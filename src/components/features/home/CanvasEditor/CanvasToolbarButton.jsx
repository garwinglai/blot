"use client";

export default function CanvasToolbarButton({ icon: Icon, label, active, disabled, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors ${
        active
          ? "bg-plum/15 text-plum"
          : disabled
          ? "text-slate/30 cursor-not-allowed"
          : "text-slate hover:text-ink hover:bg-slate/10"
      }`}
    >
      {typeof Icon === "string" ? (
        <span className="text-sm font-semibold">{Icon}</span>
      ) : (
        <Icon className="w-4.5 h-4.5" />
      )}
    </button>
  );
}
