"use client";

import { PriceBlock } from "@/components/ui/PriceBlock";
import { PLANS } from "@/lib/billing/creditConfig";
import { planCapacityRange } from "@/lib/billing/planCapacity";

/**
 * One plan inside the trial-over modal.
 *
 * ⚠️ STILL NOT PaywallPlanCard, THOUGH THE ORIGINAL REASON IS GONE. That card's
 * button and footnote used to sell the money-back challenge, which made reuse
 * impossible; the challenge was retired on 2026-09-01 and the two cards are now
 * close. They stay separate because they answer different questions: the paywall
 * card is one option among "or keep going on your trial", this one is shown to
 * someone whose trial has already run out. If they ever converge completely,
 * merging them is a fair call.
 *
 * ⚠️ IT LEADS WITH CAMPAIGNS, NOT CREDITS. The whole point of the trial was to
 * stop making people do credit arithmetic; printing "1,300 credits every month"
 * at the exact moment we ask for money would put it straight back. planCapacity
 * already derives what a month buys, so the card says that instead.
 */
export default function TrialPlanCard({ planId, interval, busy, onSubscribe }) {
  const config = PLANS[planId];
  const capacity = planCapacityRange(planId);

  return (
    <div className="flex flex-col rounded-2xl border border-ink/10 bg-card p-5">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate">
        {config.label}
      </p>

      {/* ⚠️ NO onIntervalChange, AND THAT IS WHAT PICKS THE LAYOUT. Given the
          handler PriceBlock draws its own switch inside the card; withheld, it
          renders the standalone "$299 every 6 months, save $55" line instead and
          leaves the term to the single control above both cards. Same component,
          same shape as the landing page. */}
      <PriceBlock planId={planId} interval={interval} />

      {/* ⚠️ flex-1 IS WHAT ALIGNS THE BUTTONS. The two cards carry different
          amounts of text — Pro's saving line wraps to two at this width — so
          without it the buttons sat at different heights and the pair read as
          unfinished. This paragraph absorbs the slack instead, which pushes both
          buttons to the floor of whichever card is taller. The grid needs
          items-stretch (it has it) or the shorter card never grows to match. */}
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
