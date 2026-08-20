"use client";

import { Button } from "@/components/ui";

/**
 * The pinned bar on the campaign page: the campaign's name, and the way back to
 * the plan it was built from.
 *
 * ⚠️ THE START/STOP CONTROL USED TO LIVE HERE AND DELIBERATELY DOES NOT ANYMORE.
 * One button pinned to the bottom of the page could only ever act on the whole
 * campaign, while the thing an owner actually wants to stop is usually one ad
 * set or one ad. So the switches moved to the rows they act on (Ad Sets and Ads)
 * and the campaign-level one moved to the top of the Campaign view, beside the
 * campaign it belongs to. Each switch now sits next to its own subject, and
 * none of them is a page-level button whose scope you have to guess.
 *
 * What is left is the one thing this bar was always good at: the two panels are
 * the same campaign seen from either end (what was decided, and what it is
 * doing), and moving between them should not go through the list.
 *
 * Renders nothing when there is no plan behind this campaign — a campaign
 * imported from Meta has none, and an empty bar is worse than no bar.
 */
export default function PlanLinkFooter({ statusLabel, onViewPlan }) {
  if (!onViewPlan) return null;

  return (
    <div className="shrink-0 border-t border-ink/10 bg-paper/95 px-3 py-2.5 backdrop-blur">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[12px] text-slate">{statusLabel}</p>
        <Button size="sm" variant="secondary" onClick={onViewPlan}>View plan</Button>
      </div>
    </div>
  );
}
