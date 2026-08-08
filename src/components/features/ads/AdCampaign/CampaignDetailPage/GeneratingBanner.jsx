"use client";

/**
 * Floats bottom-right, just above the wizard footer, on every plan surface
 * (Campaign / Ad sets / Ads / Review) while the creative batch is still
 * generating. It sits over the content instead of at the top of a page so it
 * stays visible wherever the user has scrolled — the inline banner it replaced
 * scrolled away and the user lost track of the build.
 *
 * Editing is locked during this window (a half-built plan shouldn't be edited
 * under the user), so the card says why, and hands off to the Ads page where the
 * creatives are actually landing.
 */
export default function GeneratingBanner({ onViewAds }) {
  return (
    <div className="absolute bottom-full right-4 mb-3 z-20 max-w-[calc(100%-2rem)]">
      <div className="flex items-center gap-3 rounded-xl border border-slate/15 bg-paper px-3.5 py-2.5 shadow-[0_4px_16px_-4px_rgba(15,23,42,0.18)]">
        <span className="w-4 h-4 rounded-full border-2 border-plum/25 border-t-plum animate-spin shrink-0" />
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-ink">Generating creatives…</p>
          <p className="text-[11px] text-slate/70">Editing is locked until your ads finish building.</p>
        </div>
        {onViewAds && (
          <button
            type="button"
            onClick={onViewAds}
            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-plum/10 text-plum text-[12px] font-medium hover:bg-plum/15 transition-colors whitespace-nowrap"
          >
            View Ads
          </button>
        )}
      </div>
    </div>
  );
}
