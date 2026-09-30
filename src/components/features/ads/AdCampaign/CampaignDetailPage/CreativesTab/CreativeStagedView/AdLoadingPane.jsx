"use client";

import BlobbyHeader from "@/components/ui/BlobbyHeader";

/**
 * An ad that is still being made, as its own page shows it.
 *
 * ⚠️ NO COUNTS HERE. Owner call 2026-09-29: which ads are done lives in the generating pill's
 * checklist, where each ticks off as it lands. This page is one ad, so it says only that this
 * one is on its way, and that the finished ones can be opened meanwhile.
 */
export default function AdLoadingPane({ title = "Blot is making this ad" }) {
  return (
    <div className="h-full flex flex-col items-center justify-center px-8 py-6 text-center">
      <BlobbyHeader />
      <h3 className="text-[15px] font-semibold text-ink mb-1">{title}</h3>
      <p className="max-w-xs text-[12px] text-slate leading-relaxed">
        It opens here when it&rsquo;s ready. Ads that are done can be opened now, and you can edit them once the rest finish.
      </p>
    </div>
  );
}
