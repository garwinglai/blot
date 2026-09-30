"use client";

/**
 * One row of equal-width choices where exactly one is on. The preview drawer
 * stacks two of them, platform over placement, so every view of the ad is one
 * click away and the current one is always readable at a glance.
 */
export default function Segmented({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-slate/10 p-0.5">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.id)}
            className={`flex-1 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              on ? "bg-card text-ink shadow-sm" : "text-slate hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
