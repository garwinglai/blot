"use client";

import { readTestReach } from "@/lib/ads/plan/readTestReach";

/**
 * Whether the run is big enough to actually name a winner, drawn as one bar.
 *
 * ⚠️ IT IS THE ANSWER TO "SO WHAT" UNDER THE ANGLE LIST. Three angles on a table say
 * nothing about whether the comparison can finish. This is the number the owner needs in
 * the same breath: what each side gets, against what a call takes.
 *
 * ⚠️ FALLING SHORT IS THE CASE WORTH DRAWING, so the bar shows the gap rather than hiding
 * it. A plan that reaches the call fills the bar and says so in one line; one that does not
 * shows how far it gets and what fewer sides would buy, which is the only lever an owner
 * has here that is not "spend more".
 */
export default function TestReach({ planData }) {
  const reach = readTestReach(planData);
  if (!reach) return null;

  const { perSide, toCall, side, sides, reachesCall, daysToCall, fewerSides } = reach;
  // The bar is the SIDE's progress toward a call, capped so an over-delivering plan draws a
  // full bar rather than overflowing its track.
  const pct = Math.max(2, Math.min(100, Math.round((perSide / toCall) * 100)));

  return (
    <div className="mt-4">
      <div className="flex items-center gap-3.5">
        <div className="relative h-2 flex-grow rounded-full bg-silver/30">
          <div
            className={`absolute inset-y-0 left-0 rounded-full ${reachesCall ? "bg-sage" : "bg-amber-deep"}`}
            style={{ width: `${pct}%` }}
          />
          {/* Where a call becomes possible. Drawn only when the bar has room to show it. */}
          {reachesCall && perSide > toCall && (
            <span
              aria-hidden="true"
              className="absolute -inset-y-1 w-0.5 bg-ink"
              style={{ left: `${Math.round((toCall / perSide) * 100)}%` }}
            />
          )}
        </div>
        <p className="whitespace-nowrap text-[13px] tabular-nums text-slate">
          <span className="font-semibold text-ink">{perSide} each</span>
          <span className="px-1.5 text-silver" aria-hidden="true">·</span>
          naming a winner needs {toCall}
        </p>
      </div>
      <p className="mt-2 max-w-[68ch] text-[12.5px] leading-relaxed text-slate">
        {reachesCall
          ? `Enough to name a winning ${side} with confidence inside the run.`
          : `At this budget the ${sides} ${side}s split the results too many ways to call one, and would need about ${daysToCall} days.`}
        {!reachesCall && fewerSides
          ? ` Comparing ${fewerSides.sides} instead reaches a call in about ${fewerSides.daysToCall} days.`
          : ""}
      </p>
    </div>
  );
}
