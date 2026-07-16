"use client";

import { adSetNavLabel } from "@/lib/ads/plan/naming";
import Tooltip from "@/components/ui/Tooltip";

/**
 * Sticky jump-nav for the Ad sets page — lists the campaign's ad sets so a long
 * list is one click away instead of a scroll. Each item smooth-scrolls to its
 * card (anchored by `id="adset-{i}"` in PlanAdSetsTab). Read-only navigation;
 * editing stays on the cards. The parent controls width; the rail just sticks
 * to the top. The rail is kept narrow, so labels truncate — a portal Tooltip
 * (not native title) surfaces the full name on hover, floating above the panel.
 */
export default function AdSetNavRail({ adSets = [], planData = null }) {
  function jumpTo(i) {
    if (typeof document === "undefined") return;
    document.getElementById(`adset-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <nav className="self-start sticky top-4">
      <p className="px-2 mb-1 text-[11px] font-medium text-slate/70">Ad sets</p>
      <ul className="space-y-0.5">
        {adSets.map((a, i) => {
          const label = adSetNavLabel(a, i, { planData });
          return (
            <li key={a.id ?? i}>
              <Tooltip label={label} className="w-full min-w-0">
                <button
                  type="button"
                  onClick={() => jumpTo(i)}
                  className="w-full min-w-0 text-left px-2 py-1.5 rounded-md text-[12px] text-ink hover:bg-slate/5 truncate transition-colors"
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
