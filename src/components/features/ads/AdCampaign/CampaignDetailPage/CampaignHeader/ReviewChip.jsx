"use client";

import { ClockIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { reviewChipLabel, reviewChipDetail } from "@/lib/ads/adReviewStatus";

/**
 * "All 3 ads in review" as a chip, with what that means written out beneath it,
 * beside the campaign's status, not instead of it. A campaign mid-review still
 * spends on ads that already cleared, so it must never replace "Live on Meta".
 *
 * The explanation is shown, not hidden behind a help icon. A small chip with the
 * why on hover read as "something is wrong" to owners who had just pushed, which
 * is the moment they most need to know this is normal and how long it takes.
 *
 * Renders nothing once everything has cleared.
 */
export default function ReviewChip({ summary }) {
  const label = reviewChipLabel(summary);
  if (!label) return null;

  const rejected = summary.rejected > 0 && summary.inReview === 0;
  const Icon = rejected ? ExclamationTriangleIcon : ClockIcon;

  return (
    <div className="flex flex-col items-start gap-1.5 min-w-0">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
          rejected ? "bg-apricot/25" : "bg-grape/15"
        }`}
      >
        <Icon className="w-4 h-4 shrink-0 text-ink" aria-hidden />
        <span className="text-[13px] font-semibold text-ink whitespace-nowrap">{label}</span>
      </span>
      <p className="text-xs text-slate leading-relaxed max-w-[52ch]">{reviewChipDetail(summary)}</p>
    </div>
  );
}
