"use client";

export default function SelectableChip({ label, selected, disabled, onClick }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        px-4 py-2 rounded-md text-sm font-medium transition-all duration-200
        ${selected
          ? "bg-plum text-paper"
          : disabled
            ? "bg-silver/30 text-slate/40 cursor-not-allowed"
            : "bg-silver/30 text-ink hover:bg-silver/50"
        }
      `}
    >
      {label}
    </button>
  );
}
