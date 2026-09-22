"use client";

import { readTestReach } from "@/lib/ads/plan/readTestReach";

/**
 * Whether this budget can name a winner, under the angles it is comparing.
 *
 * ⚠️ IT SITS WITH THE ANGLES BECAUSE THAT IS THE LEVER. The owner cannot make results
 * cheaper by deciding to, but they can compare fewer things, and one fewer side splits
 * the same budget fewer ways. Putting the shortfall next to the list it is about is what
 * makes it actionable rather than a complaint.
 *
 * The bar is filled to what one side gets against what a call takes, so a plan that is
 * nowhere near shows it at a glance and no one has to divide.
 */
export default function TestReach({ planData }) {
  const reach = readTestReach(planData);
  if (!reach) return null;

  const { perSide, toCall, side, sides, durationDays, reachesCall, daysToCall, fewerSides } = reach;
  const fill = Math.min(perSide / toCall, 1) * 100;

  return (
    <div className="mt-4 border-t border-silver/35 pt-4">
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 rounded-full bg-silver/45">
          <div
            className={`h-full rounded-full ${reachesCall ? "bg-sage-deep" : "bg-amber-deep"}`}
            style={{ width: `${Math.max(fill, 2)}%` }}
          />
        </div>
        <p className="whitespace-nowrap text-[12.5px] tabular-nums text-slate">
          <span className="font-semibold text-ink">{perSide} per {side}</span> of the {toCall} a call takes
        </p>
      </div>
      <p className="mt-2 max-w-[68ch] text-[13px] leading-relaxed text-slate">
        {reachesCall
          ? `Over ${durationDays} days each ${side} gets about ${perSide} results, so a winner can be named inside the window.`
          : `Over ${durationDays} days each ${side} gets about ${perSide} results. At that pace naming a winner takes about ${daysToCall} days, so this budget will show you what a result costs but not which ${side} wins.`}
        {fewerSides
          ? ` Comparing ${fewerSides.sides} instead of ${sides} splits the same budget fewer ways and gets there in about ${fewerSides.daysToCall} days.`
          : ""}
      </p>
    </div>
  );
}
