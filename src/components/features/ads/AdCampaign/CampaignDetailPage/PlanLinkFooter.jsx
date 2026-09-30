"use client";

import { Button } from "@/components/ui";

/**
 * The pinned bar on the campaign page: the agent watching it, and the way back to the plan it
 * was built from. No campaign name: the panel header already says it, and repeated here it
 * was a second copy of the title in the one bar meant for actions.
 *
 * ⚠️ NO CAMPAIGN START/STOP CONTROL HERE, ON PURPOSE. A page-level button could only ever act
 * on the whole campaign, while the thing an owner wants to stop is usually one ad set or one
 * ad. Those switches sit next to their own subject instead: on the Ad Sets and Ads rows, and
 * the campaign-level one in the header beside the name and status pill. The Auto-agent is NOT
 * an exception to that rule, because its subject is the agent rather than the campaign: pausing
 * it stops a report arriving and changes nothing on Meta.
 *
 * ⚠️ IT NO LONGER NEEDS A PLAN TO EXIST. It used to return null without one, which was right
 * while the only thing in it was a link back to a plan — and wrong the moment it also carried
 * the agent, because a campaign IMPORTED from Meta has no plan and is exactly the campaign an
 * owner most wants to put an agent on. Empty is still nothing: with neither half there is no
 * bar.
 */
export default function PlanLinkFooter({ onViewPlan, autoAgent = null }) {
  if (!onViewPlan && !autoAgent) return null;

  return (
    <div className="shrink-0 border-t border-ink/10 bg-paper/95 px-3 py-2.5 backdrop-blur">
      <div className="flex items-center justify-end gap-3">
        {/* ⚠️ THE AGENT SITS BESIDE THE ACTION, the same grouping the builder's footer uses. On
            the far left it reads as a separate feature with a lake of empty bar between it and
            everything else. `min-w-0` here and `shrink-0` on the button is what truncates the
            agent's own line rather than pushing the button off a narrow panel. */}
        <div className="flex min-w-0 items-center gap-3">
          {autoAgent}
          {onViewPlan && (
            <div className="shrink-0">
              <Button size="sm" variant="secondary" onClick={onViewPlan}>View draft</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
