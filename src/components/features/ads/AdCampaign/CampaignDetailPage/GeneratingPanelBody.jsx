"use client";

import { ChevronRightIcon } from "@heroicons/react/16/solid";
import GeneratingChecklist from "./GeneratingChecklist";

/**
 * The open side panel: what is happening and why editing waits, every ad with its tick, and
 * the two things the owner can do about it (look at the ads, or stop).
 *
 * ⚠️ FIXED WIDTH ON PURPOSE. The aside animates its own width when it folds; at a fixed width
 * this content is clipped as it closes instead of reflowing into a squashed column mid-slide.
 */
export default function GeneratingPanelBody({ width, stopping, done, total, ads, onGoToAd, onViewAds, onStop, onToggle }) {
  return (
    <div className="flex h-full flex-col" style={{ width }}>
      <div className="flex items-start gap-2.5 px-3.5 pt-3.5 pb-3 border-b border-hairline">
        <span className="w-4 h-4 rounded-full border-2 border-plum/25 border-t-plum animate-spin shrink-0" />
        <div className="min-w-0 flex-1 -mt-px">
          <p className="text-[12px] font-medium text-ink">{stopping ? "Stopping…" : "Generating creatives…"}</p>
          {!stopping && total > 0 && (
            <p className="text-[11px] text-slate tabular-nums">{done} of {total} done</p>
          )}
          <p className="mt-1.5 text-[11px] leading-snug text-slate">
            {stopping
              ? "Finishing the ad in progress, then stopping."
              : "Open a finished ad to look. Editing unlocks once they all finish."}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded="true"
          aria-label="Collapse"
          title="Collapse"
          className="shrink-0 -mr-1.5 -mt-1 w-7 h-7 grid place-items-center rounded-lg text-slate hover:text-ink hover:bg-slate/10 transition-colors"
        >
          <ChevronRightIcon aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-1.5 [scrollbar-width:thin]">
        <GeneratingChecklist ads={ads} onGoToAd={onGoToAd} />
      </div>
      {(onViewAds || onStop) && (
        <div className="flex items-center gap-2 px-3.5 py-3 border-t border-hairline">
          {onViewAds && (
            <button
              type="button"
              onClick={onViewAds}
              className="px-2.5 py-1.5 rounded-lg bg-plum/10 text-plum text-[12px] font-medium hover:bg-plum/15 transition-colors whitespace-nowrap"
            >
              View ads
            </button>
          )}
          {onStop && (
            <button
              type="button"
              onClick={onStop}
              disabled={stopping}
              className="ml-auto inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-slate text-[12px] hover:text-ink hover:bg-slate/10 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
            >
              <svg viewBox="0 0 16 16" className="w-3 h-3" aria-hidden="true">
                <rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" />
              </svg>
              Stop
            </button>
          )}
        </div>
      )}
    </div>
  );
}
