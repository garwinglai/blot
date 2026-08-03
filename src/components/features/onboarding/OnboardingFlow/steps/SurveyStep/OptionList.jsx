"use client";

/** Single-select radio list. Matches the account picker on the Meta step. */
export default function OptionList({ options, value, onChange }) {
  return (
    <div className="space-y-2">
      {options.map((option) => {
        const isSelected = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`w-full flex items-center gap-3 p-3 rounded-lg border-2 transition-all text-left ${
              isSelected ? "border-plum bg-plum/5" : "border-slate/20 hover:border-slate/40"
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                isSelected ? "border-plum" : "border-slate/40"
              }`}
              aria-hidden
            >
              {isSelected && <span className="w-2 h-2 rounded-full bg-plum" />}
            </span>
            <span className="text-sm font-medium text-ink">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
