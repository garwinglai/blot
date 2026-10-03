"use client";

import { BlotMascot } from "@/components/ui/Icons";

/**
 * An ad that is still being made, as its own page shows it.
 *
 * The page shows the shape of what is coming: an ad card with its name line, picture and
 * copy, with Blot in the picture and the picture's sweep the one moving part. It reads as
 * this ad being put together, where a mascot floating in an empty pane read as nothing
 * happening here.
 *
 * ⚠️ NO COUNTS HERE. Owner call 2026-09-29: which ads are done lives in the generating
 * panel's checklist, where each ticks off as it lands. This page is one ad, so it says only
 * that this one is on its way, and that the finished ones can be opened meanwhile.
 */
export default function AdLoadingPane({ title = "Blot is making this ad" }) {
  return (
    <div className="h-full flex flex-col items-center justify-center px-8 py-6 text-center">
      <div className="w-[216px] rounded-2xl border border-hairline bg-raised p-3 text-left shadow-sm" aria-hidden="true">
        <div className="mb-3 flex items-center gap-2">
          <span className="h-6 w-6 shrink-0 rounded-full bg-slate/15" />
          <span className="flex-1 space-y-1.5">
            <Line className="w-20" />
            <Line className="w-12 bg-slate/10" />
          </span>
        </div>
        <div className="relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-plum/[0.08]">
          <span className="absolute inset-0 animate-skeleton-shimmer" />
          <BlotMascot className="h-14 w-14" />
        </div>
        <div className="mt-3 space-y-1.5">
          <Line className="w-full" />
          <Line className="w-4/5" />
        </div>
        <div className="mt-3 flex items-center justify-between">
          <Line className="w-16" />
          <span className="h-5 w-16 rounded-md bg-plum/15" />
        </div>
      </div>
      <h3 className="mt-5 mb-1 text-[15px] font-semibold text-ink">{title}</h3>
      <p className="max-w-xs text-[12px] leading-relaxed text-slate">
        It shows up here the moment it&rsquo;s ready. Ads that are done open from the list.
      </p>
    </div>
  );
}

function Line({ className = "" }) {
  return <span className={`block h-1.5 rounded-full bg-slate/15 ${className}`} />;
}
