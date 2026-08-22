"use client";

import { FILTERS, matchesFilter } from "./userFilters";

/**
 * The funnel filters, each carrying its own count so the drop-off is legible
 * before anything is clicked.
 */
export default function FilterChips({ users, filter, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {FILTERS.map((f) => {
        const count = users.filter((u) => matchesFilter(u, f.id)).length;
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => onChange(f.id)}
            className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
              filter === f.id
                ? "border-plum/40 bg-plum/10 text-plum"
                : "border-slate/20 text-slate hover:text-ink"
            }`}
          >
            {f.label}
            <span className="ml-1.5 tabular-nums opacity-60">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
