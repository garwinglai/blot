"use client";

export default function SelectableChip({ label, selected, disabled, onClick, fontFamily, fullWidth, size }) {
  const sm = size === "sm";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`
        ${sm ? "px-2 py-0.5 text-[11px] min-h-[44px] flex items-center" : "px-4 py-2 text-sm"}
        rounded-md font-medium transition-all duration-200
        ${fullWidth ? "w-full" : ""}
        ${selected
          ? "bg-plum text-on-plum"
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
