"use client";

import { CheckIcon } from "@heroicons/react/20/solid";

/**
 * One tappable choice in the Regenerate picker. The whole tile is the target, not a 16px box.
 * `hint` makes it the lead option ("Entire ad"): taller, with a line saying what it covers.
 */
export default function RegenerateOption({ label, hint, checked, onToggle }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className={`w-full flex items-center gap-3 rounded-lg border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
        hint ? "px-4 py-3.5" : "px-3 py-2.5"
      } ${checked ? "border-plum bg-plum/8" : "border-hairline bg-card hover:border-slate"}`}
    >
      <span
        className={`shrink-0 flex items-center justify-center w-[18px] h-[18px] rounded-[5px] border transition-colors ${
          checked ? "bg-plum border-plum text-on-plum" : "border-silver bg-raised"
        }`}
      >
        {checked && <CheckIcon className="w-3.5 h-3.5" />}
      </span>
      <span className="min-w-0">
        <span className={`block text-ink ${hint ? "text-[14px] font-medium" : "text-[13px]"}`}>{label}</span>
        {hint && <span className="block text-[12px] text-slate mt-0.5">{hint}</span>}
      </span>
    </button>
  );
}
