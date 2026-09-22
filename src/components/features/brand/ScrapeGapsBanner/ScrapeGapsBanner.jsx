"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

import { gapLabelsForScope } from "@/lib/brand/scrapeGaps";

/**
 * What the crawl just came back without, named on the tab that can fix it.
 *
 * ⚠️ `gaps` is the crawl's own answer, handed in by whoever ran it. This
 * component never reads the live fields, which is the whole point: a field the
 * owner clears months later is not something the crawl missed, and telling them
 * it was reads as a broken product.
 *
 * It follows that there is no persisted dismissal either. The gaps live in the
 * import's own state, so the banner is already gone on the next load, and a
 * re-import is what brings a fresh one back.
 */
export default function ScrapeGapsBanner({ gaps, scope }) {
  const [dismissed, setDismissed] = useState(false);
  const fields = gapLabelsForScope(gaps, scope);

  if (dismissed || fields.length === 0) return null;

  return (
    <div className="mb-6 flex gap-3 rounded-md bg-apricot/10 px-4 py-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-ink">
          We couldn&apos;t pull these from your site
        </p>
        <p className="text-xs text-slate mt-1 leading-relaxed">
          {fields.join(", ")}. Add them manually below to sharpen Blot&apos;s recommendations.
        </p>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="text-slate hover:text-ink shrink-0 self-start p-0.5"
        aria-label="Dismiss"
      >
        <XMarkIcon className="w-4 h-4" />
      </button>
    </div>
  );
}
