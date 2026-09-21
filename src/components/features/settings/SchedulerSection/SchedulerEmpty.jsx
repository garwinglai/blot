"use client";

import { Button } from "@/components/ui/Button";

/**
 * The empty state, which is the whole sell.
 *
 * ⚠️ THIS IS NOT DECORATION. Nothing watches a campaign unless the owner sets this
 * up, so the one job of this screen is to say plainly what happens if they don't.
 * It says what Blot checks, when they hear about it, and what it won't do without
 * them — because "an agent that watches your spend" is worth nothing to someone who
 * suspects it might also change it.
 *
 * No feature grid, no icon row. Three lines and a button.
 */
export default function SchedulerEmpty({ onCreate, canCreate }) {
  return (
    <div className="py-10 text-center">
      <h3 className="text-lg font-medium text-ink">Have Blot watch your campaign</h3>
      <p className="mt-2 text-sm text-slate max-w-md mx-auto leading-relaxed">
        Blot reads your campaign on the morning you pick, works out what changed and what
        it means, and sends you the report with what to do next.
      </p>
      <p className="mt-3 text-sm text-slate max-w-md mx-auto leading-relaxed">
        Nothing gets changed on Meta. Every move waits for you to approve it.
      </p>

      <div className="mt-6">
        <Button onClick={onCreate} disabled={!canCreate}>Create a scheduler</Button>
        {!canCreate && (
          // The honest reason, not a disabled button that says nothing. Someone whose
          // campaign is still a draft should know that is the thing to fix.
          <p className="mt-3 text-xs text-slate">
            You need a campaign live on Meta before Blot can watch one.
          </p>
        )}
      </div>
    </div>
  );
}
