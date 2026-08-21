"use client";

import { ClockIcon, ExclamationTriangleIcon, QuestionMarkCircleIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import { reviewChipLabel, reviewChipDetail } from "@/lib/ads/adReviewStatus";

/**
 * "2 of 3 ads in review" plus a help icon — beside the campaign's status, not
 * instead of it.
 *
 * ⚠️ IT SITS NEXT TO THE STATUS BECAUSE IT IS A DIFFERENT FACT. A campaign
 * mid-review is genuinely live and genuinely spending on whichever ads already
 * cleared; only the ones still queued can't run. Replacing "Live on Meta" with
 * "In review" would tell someone whose money is already moving that nothing is
 * happening yet, which is the one thing a status must never do.
 *
 * ⚠️ THE COUNT IS IN THE LABEL, THE EXPLANATION IS BEHIND THE ICON. What is
 * visible has to be the part that changes the reader's mind — how many of their
 * ads cannot run yet. What "in review" means, how long Meta takes, and what the
 * remaining ads are doing are all follow-ups, and follow-ups can cost a hover.
 * The help icon is a real button so it is reachable by keyboard, not just by
 * mouse; it has no click action because there is nothing to go to.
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
      className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-1.5 pr-1 ${
        rejected ? "bg-apricot/25" : "bg-grape/15"
      }`}
    >
      <Icon className="w-3 h-3 shrink-0 text-slate" aria-hidden />
      <span className="text-[11px] font-medium text-ink whitespace-nowrap">{label}</span>
      <Tooltip label={reviewChipDetail(summary)}>
        <button
          type="button"
          aria-label={`What does "${label}" mean?`}
          className="inline-flex shrink-0 text-slate/60 hover:text-slate focus-visible:text-slate transition-colors"
        >
          <QuestionMarkCircleIcon className="w-3.5 h-3.5" aria-hidden />
        </button>
      </Tooltip>
    </span>
  );
}
