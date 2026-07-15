"use client";

/**
 * Shown at the top of the Campaign / Ad sets / Ads surfaces while the creative
 * batch (ads + hooks) is still generating. Editing is locked during this window
 * — a half-built plan shouldn't be edited under the user — so the banner tells
 * them why the Edit buttons are gone and to wait.
 */
export default function GeneratingBanner() {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-plum/20 bg-plum/5 px-3 py-2 mb-4">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-plum/30 border-t-plum animate-spin shrink-0" />
      <span className="text-[12px] font-medium text-plum">Generating creatives…</span>
      <span className="text-[12px] text-slate/70">Editing is locked until your ads finish building.</span>
    </div>
  );
}
