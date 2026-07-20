"use client";

import { useState, useRef, useCallback } from "react";
import { FunnelIcon } from "@heroicons/react/24/outline";
import { CheckIcon } from "@heroicons/react/24/solid";
import { useClickOutside } from "@/hooks";

export const ASSET_FILTERS = [
  { key: "all", label: "All assets" },
  { key: "image", label: "Images" },
  { key: "video", label: "Videos" },
];

/**
 * Funnel control for the asset picker. Filters the grid to images or videos.
 * The icon fills in when a filter is active so the narrowed list never looks
 * like an empty library.
 */
export default function AssetFilterMenu({ value, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setIsOpen(false), []);
  useClickOutside(ref, close, isOpen);

  const active = value !== "all";
  const current = ASSET_FILTERS.find((f) => f.key === value) || ASSET_FILTERS[0];

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-label={`Filter assets: ${current.label}`}
        className={`inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium rounded-md border transition-colors ${
          active
            ? "border-plum/40 bg-plum/10 text-plum"
            : "border-slate/25 bg-card text-ink hover:border-slate/40"
        }`}
      >
        <FunnelIcon className="w-4 h-4" />
        {active ? current.label : "Filter"}
      </button>

      {isOpen && (
        <div className="absolute top-full right-0 mt-1 z-50 min-w-[150px] rounded-md border border-slate/25 bg-card shadow-lg py-1">
          {ASSET_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => {
                onChange(f.key);
                close();
              }}
              className="w-full flex items-center justify-between gap-3 px-3 py-1.5 text-[13px] text-ink hover:bg-paper transition-colors"
            >
              {f.label}
              {f.key === value && <CheckIcon className="w-3.5 h-3.5 text-plum" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
