"use client";

import { ClockIcon, ExclamationTriangleIcon, QuestionMarkCircleIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import { reviewChipLabel, reviewChipDetail } from "@/lib/ads/adReviewStatus";

/**
 * "2 of 3 ads in review" plus a help icon, beside the campaign's status, not
 * instead of it. A campaign mid-review still spends on ads that already cleared,
 * so it must never replace "Live on Meta".
 *
 * The count is in the label. The explanation sits behind the help icon, which is
 * a real button so keyboards can reach it. It has no click action.
 *
 * Renders nothing once everything has cleared.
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
          className="inline-flex shrink-0 text-slate hover:text-slate focus-visible:text-slate transition-colors"
        >
          <QuestionMarkCircleIcon className="w-3.5 h-3.5" aria-hidden />
        </button>
      </Tooltip>
    </span>
  );
}
