"use client";

import { META_OBJECTIVES } from "@/playbooks/goalRecommendationPlaybook";

export default function ObjectivePicker({ value, recommended, available, onChange }) {
  const options = (available && available.length > 0 ? available : Object.keys(META_OBJECTIVES)).filter(
    (k) => META_OBJECTIVES[k]
  );

  return (
    <div className="flex items-center gap-3 mb-4">
      <span className="text-xs text-slate uppercase tracking-wide">Objective</span>
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="appearance-none rounded-lg border border-slate/15 bg-white/60 py-1.5 pl-3 pr-8 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-plum/30"
        >
          {options.map((key) => (
            <option key={key} value={key}>
              {META_OBJECTIVES[key].label}
            </option>
          ))}
        </select>
        <svg
          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate"
          viewBox="0 0 12 12"
          fill="none"
        >
          <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {value === recommended && (
        <span className="text-[11px] text-plum/80">Recommended for your industry</span>
      )}
    </div>
  );
}
