"use client";

import { useRef, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useClickOutside } from "@/hooks";
import { SORT_OPTIONS } from "./moveSort";

// Compact sort control, sized to the section header (the nav Dropdown is 14px + left-anchored, too
// heavy for a row of section chrome). Right-anchored so its menu never overflows the edge.
export default function SortMenu({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useClickOutside(ref, () => setOpen(false), open);
  const current = SORT_OPTIONS.find((o) => o.key === value) || SORT_OPTIONS[0];
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 text-[11px] font-medium text-slate transition-colors hover:text-ink"
      >
        Sort by:
        <span className="text-ink">{current.label}</span>
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1.5 min-w-[132px] rounded-lg border border-slate/12 bg-paper py-1 shadow-lg">
          {SORT_OPTIONS.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => { onChange(o.key); setOpen(false); }}
              className={`block w-full px-3 py-1.5 text-left text-[12px] transition-colors hover:bg-slate/[0.04] ${o.key === value ? "font-medium text-ink" : "text-slate"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
