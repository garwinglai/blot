"use client";

import { ChevronUpIcon, ChevronDownIcon } from "@heroicons/react/24/solid";

const BASE = "p-3 text-[10px] font-medium text-slate/80 uppercase tracking-wide whitespace-nowrap";

/**
 * A clickable table header that drives a (column, direction) sort. First click
 * sorts descending; clicking the active column flips direction. The arrow shows
 * only on the active column (faint on hover elsewhere to hint sortability).
 */
export default function SortableTh({ label, columnId, sortConfig, onSort, align = "right", className = "" }) {
  const active = sortConfig?.column === columnId;
  const dir = active ? sortConfig.direction : null;
  const next = active && dir === "desc" ? "asc" : "desc";
  const Arrow = dir === "asc" ? ChevronUpIcon : ChevronDownIcon;

  return (
    <th className={`${BASE} ${align === "left" ? "text-left" : "text-right"} ${className}`}>
      <button
        type="button"
        onClick={() => onSort(columnId, next)}
        className={`group inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-slate ${
          align === "right" ? "flex-row-reverse" : ""
        } ${active ? "text-slate" : ""}`}
      >
        <span>{label}</span>
        <Arrow className={`w-3 h-3 shrink-0 ${active ? "opacity-100" : "opacity-0 group-hover:opacity-40"}`} />
      </button>
    </th>
  );
}
