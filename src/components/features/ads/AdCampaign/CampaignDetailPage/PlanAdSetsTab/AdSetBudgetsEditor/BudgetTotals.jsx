"use client";

const money = (cents) => `$${Math.round(cents / 100).toLocaleString()}`;

/**
 * What the ad sets add up to, against what the plan was built on.
 *
 * ⚠️ IT REPORTS, IT DOES NOT POLICE. The plan's budget is where Blot's numbers
 * came from — the cost per result it projects, the learning-phase read — so a
 * total that has drifted away from it is worth saying out loud. It is not an
 * error: an owner who means to spend more is allowed to, and Meta will let them.
 * Saving moves the plan's budget to whatever the ad sets say.
 */
export default function BudgetTotals({ totalCents, plannedCents, isLifetime }) {
  const cadence = isLifetime ? "over the run" : "a day";
  const diff = totalCents - plannedCents;
  const off = plannedCents > 0 && Math.abs(diff) >= 100;

  return (
    <div className="mt-4 rounded-xl border border-hairline bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] text-slate">The campaign spends</span>
        <span className="text-[17px] font-semibold tabular-nums text-ink">
          {money(totalCents)} {cadence}
        </span>
      </div>
      {plannedCents > 0 && (
        <p className="mt-2 text-[12.5px] leading-relaxed text-slate">
          {off ? (
            <>
              That is {money(Math.abs(diff))} {diff > 0 ? "more" : "less"} than the {money(plannedCents)} this plan
              was built on. Saving makes {money(totalCents)} the plan&apos;s budget, so the numbers Blot quotes follow
              the money.
            </>
          ) : (
            <>Matches the {money(plannedCents)} this plan was built on.</>
          )}
        </p>
      )}
    </div>
  );
}
