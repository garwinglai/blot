"use client";

import { adSetNavLabel } from "@/lib/ads/plan/naming";
import Tooltip from "@/components/ui/Tooltip";

/**
 * Sticky page-switcher for the Ad sets page — lists the campaign's ad sets and
 * switches which one is shown (one ad set per page). Clicking an item selects
 * that set via `onSelect`; the active one is highlighted. The parent controls
 * width; the rail just sticks to the top. The rail is kept narrow, so labels
 * truncate — a portal Tooltip (not native title) surfaces the full name on
 * hover, floating above the panel.
 */
export default function AdSetNavRail({ adSets = [], planData = null, activeIndex = 0, onSelect }) {
  return (
    <nav className="self-start sticky top-4">
      <p className="px-2 mb-1 text-[11px] font-medium text-slate/70">Ad sets</p>
      <ul className="space-y-0.5">
        {adSets.map((a, i) => {
          const label = adSetNavLabel(a, i, { planData });
          const isActive = i === activeIndex;
          return (
            <li key={a.id ?? i}>
              <Tooltip label={label} className="w-full min-w-0">
                <button
                  type="button"
                  onClick={() => onSelect?.(i)}
                  aria-current={isActive ? "page" : undefined}
                  className={`w-full min-w-0 text-left px-2 py-1.5 rounded-md text-[12px] truncate transition-colors ${
                    isActive ? "bg-plum/10 text-plum font-medium" : "text-ink hover:bg-slate/5"
                  }`}
                >
                  {label}
                </button>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
