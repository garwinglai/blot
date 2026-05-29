"use client";

// Shared radio-style option card for the single-select field editors
// (Objective, Optimization event, Audience, Pixel). Plum ring + fill when
// selected, matching the brand accent used across the plan brief.
export default function RadioCard({ selected, onSelect, title, description, meta, disabled }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      className={`w-full flex items-start gap-3 text-left px-3 py-2.5 rounded-md border transition-colors disabled:opacity-50 ${
        selected ? "border-plum bg-plum/5" : "border-slate/20 hover:border-slate/40"
      }`}
    >
      <span
        className={`mt-0.5 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
          selected ? "border-plum" : "border-slate/30"
        }`}
      >
        {selected && <span className="w-2 h-2 rounded-full bg-plum" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-[13px] text-ink font-medium">{title}</span>
          {meta && <span className="text-[11px] text-slate shrink-0">{meta}</span>}
        </span>
        {description && (
          <span className="block text-[12px] text-slate mt-0.5 leading-relaxed">{description}</span>
        )}
      </span>
    </button>
  );
}
