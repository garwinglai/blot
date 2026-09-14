"use client";

import { PriceBlock } from "@/components/ui/PriceBlock";
import { PLANS } from "@/lib/billing/creditConfig";
import { planCapacityRange } from "@/lib/billing/planCapacity";

/**
 * One plan inside the trial-over modal.
 *
 * It leads with campaigns, not credits. planCapacity derives what a month buys,
 * so the card says that instead of a credit count.
 */
export default function TrialPlanCard({ planId, interval, busy, onSubscribe }) {
  const config = PLANS[planId];
  const capacity = planCapacityRange(planId);

  return (
    <div className="flex flex-col rounded-2xl border border-ink/10 bg-card p-5">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate">
        {config.label}
      </p>

      {/* No onIntervalChange on purpose. With it, PriceBlock draws its own
          switch. Without it, PriceBlock renders the standalone price line and
          leaves the term to the single control above both cards. */}
      <PriceBlock planId={planId} interval={interval} />

      {/* flex-1 absorbs the height difference between cards so both buttons sit
          at the bottom. It relies on items-stretch on the parent grid. */}
      <p className="mt-4 flex-1 text-sm text-ink">
        About <span className="font-semibold">{capacity.campaigns[0]} campaigns</span> a month,
        with the ads and the analysis that go with them.
      </p>

      <button
        type="button"
        onClick={() => onSubscribe(planId, interval)}
        disabled={!!busy}
        className="mt-5 w-full shrink-0 rounded-lg bg-plum px-4 py-3 text-sm font-medium text-on-plum transition-opacity duration-200 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy === planId ? "Opening checkout..." : `Choose ${config.label}`}
      </button>
    </div>
  );
}
