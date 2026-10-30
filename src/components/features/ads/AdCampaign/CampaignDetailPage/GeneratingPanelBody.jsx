"use client";

import { BlotMascot } from "@/components/ui/Icons";
import GeneratingChecklist from "./GeneratingChecklist";
import GeneratingProgressBar from "./GeneratingProgressBar";
import { etaLine, formatElapsed } from "./generatingEta";

/**
 * The open side panel: Blot at work, how many ads exist so far, every ad with its picture
 * as it lands, and the two things the owner can do about it (look at the ads, or stop).
 *
 * The clock sits under the bar beside the usual range. The range is plain words, the clock is
 * numbers, so the two never read as one claim.
 *
 * Why editing waits is said once, above the pane (EditPausedBanner), so it isn't here too.
 *
 * ⚠️ FIXED WIDTH ON PURPOSE. The aside animates its own width when it folds; at a fixed width
 * this content is clipped as it closes instead of reflowing into a squashed column mid-slide.
 */
export default function GeneratingPanelBody({ width, stopping, done, total, inBuild = null, elapsed = 0, ads, onGoToAd, onViewAds, onStop }) {
  // The range is for the ads this build makes, not every ad on the draft (adsInBuild).
  const eta = stopping ? null : etaLine(inBuild ?? total, elapsed);
  const count = stopping ? "Finishing the one in progress" : total > 0 ? `${done} of ${total} ready` : "Getting started";
  return (
    <div className="flex h-full flex-col" style={{ width }}>
      <div className="px-4 pt-4 pb-3.5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-plum/10" aria-hidden="true">
            <BlotMascot className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">{stopping ? "Stopping…" : "Making your ads"}</p>
            <p className="text-[12px] text-slate tabular-nums" aria-live="polite">{count}</p>
          </div>
        </div>
        <GeneratingProgressBar ads={ads} stopping={stopping} className="mt-3.5" />
        {!stopping && (
          <div className="mt-2 flex items-baseline justify-between gap-2 text-[11px] text-slate">
            <span>{eta}</span>
            <span className="tabular-nums">{formatElapsed(elapsed)}</span>
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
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
