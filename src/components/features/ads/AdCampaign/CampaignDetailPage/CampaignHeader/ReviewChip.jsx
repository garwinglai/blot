"use client";

import { ClockIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { reviewChipLabel } from "@/lib/ads/adReviewStatus";

/**
 * "Meta is reviewing 2 of 3 ads, up to 24 hours" — beside the campaign's status,
 * not instead of it.
 *
 * ⚠️ IT SITS NEXT TO THE STATUS PILL BECAUSE IT IS A DIFFERENT FACT. A campaign
 * mid-review is genuinely live and genuinely spending on whichever ads already
 * cleared; only the ones still queued can't run. Replacing "Live on Meta" with
 * "In review" would tell someone whose money is already moving that nothing is
 * happening yet, which is the one thing a status must never do.
 *
 * Renders nothing once everything has cleared, so it appears for the day it is
 * true and then leaves without anyone dismissing it.
 */
export default function ReviewChip({ summary }) {
  const label = reviewChipLabel(summary);
  if (!label) return null;

  const rejected = summary.rejected > 0 && summary.inReview === 0;
  const Icon = rejected ? ExclamationTriangleIcon : ClockIcon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${
        rejected ? "bg-apricot/25" : "bg-grape/15"
      }`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0 text-slate" aria-hidden />
      <span className="text-[13px] font-medium text-ink whitespace-nowrap">{label}</span>
    </span>
  );
}
