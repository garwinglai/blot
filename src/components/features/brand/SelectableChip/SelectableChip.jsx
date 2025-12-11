"use client";

export default function SelectableChip({ label, selected, disabled, onClick, fontFamily, fullWidth }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        px-4 py-2 rounded-md text-sm font-medium transition-all duration-200
        ${fullWidth ? "w-full" : ""}
        ${selected
          ? "bg-plum text-paper"
          : disabled
            ? "bg-silver/30 text-slate/40 cursor-not-allowed"
            : "bg-silver/30 text-ink hover:bg-silver/50"
        }
      `}
      style={fontFamily ? { fontFamily: `"${fontFamily}", sans-serif` } : undefined}
    >
      {label}
    </button>
  );
}
