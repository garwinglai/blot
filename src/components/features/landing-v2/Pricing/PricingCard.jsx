"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { PRICING_V2 } from "@/content/landing-v2";
import { PLANS, PAID_PLAN_IDS } from "@/lib/billing/creditConfig";
import { planCapacityRange, capacityMultipleLabel } from "@/lib/billing/planCapacity";
import { PriceBlock } from "@/components/ui/PriceBlock";
import { PRESS } from "../press";

const fmt = (n) => n.toLocaleString("en-US");

/**
 * The five bullets. Four volume claims with their counts derived from the
 * plan's credits, then the support tier — the one line that differs by tier for
 * a reason other than volume.
 *
 * Order must match PRICING_V2.volume exactly — the counts are positional, so a
 * line added there without its number here silently prints "0".
 */
// "3 to 4", or just "3" when the two ends round to the same number — a range
// whose halves are identical is a number wearing a costume.
const spanLabel = ([lo, hi]) => (lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`);

function featuresFor(plan) {
  const range = planCapacityRange(plan.planId);
  const spans = range
    ? [range.campaigns, range.analyses, range.landingPages, range.adImages]
    : [];
  return [
    ...PRICING_V2.volume.map((line, i) =>
      line.replace("{n}", spans[i] ? spanLabel(spans[i]) : "0"),
    ),
    plan.support,
  ].filter(Boolean);
}

export default function PricingCard({ plan, interval, onOpenSignup }) {
  const config = PLANS[plan.planId];
  const featured = !!plan.featured;
  // Why this plan is the one to pick, derived from the campaign counts printed
  // right below it, so the badge can never drift from the bullets it sits over.
  const valueLabel = featured ? capacityMultipleLabel(plan.planId, PAID_PLAN_IDS[0]) : null;

  return (
    <div
      // ⚠️ order-first on mobile only. Stacked, whichever card is on top is the
      // one most readers judge the price by, and Pro is the plan most of Blot's
      // avatar belongs on. Side by side, cheapest-on-the-left is how a two-card
      // price table is read, so md:order-none puts the DOM order back.
      className={`relative flex w-full flex-col rounded-3xl border p-8 shadow-sm backdrop-blur-sm ${
        featured ? "order-first border-plum/40 bg-card/80 md:order-none" : "border-ink/10 bg-card/60"
      }`}
    >
      {valueLabel ? (
        <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
          <span className="inline-flex whitespace-nowrap rounded-full bg-plum px-3.5 py-1.5 text-xs font-semibold text-on-plum shadow-md">
            {valueLabel}
          </span>
        </div>
      ) : null}

      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate">{config.label}</p>
      <p className="mt-1 text-sm text-slate">{plan.badge}</p>

      {/* No onIntervalChange: the term is chosen once above the cards
          (IntervalToggle), so PriceBlock draws no switch here — it states the
          six-month total on its own line instead. The headline stays per-month on
          both terms, the same figure the onboarding paywall shows, so a visitor
          is never quoted two different prices for one plan. */}
      <PriceBlock planId={plan.planId} interval={interval} />

      {/* ⚠️ No credit count here, on purpose. "13,000 credits every month" is a
          unit only we use: a buyer cannot price a campaign in it or compare it
          to an agency retainer. The campaigns, analyses, page reviews and
          images below are the same fact in units a buyer already thinks in.
          Credits are still what the account is metered in, and the docs
          (CreditsGuide) still teach them. */}
      {/* px-3 below sm, not px-8: the button is w-full with a centred label, so
          padding here only decides how much room the text gets before it wraps
          to two lines on a narrow phone. Keep it tight. */}
      {/* Same press as StartCta, from the same constant. This button is not
          StartCta — it is w-full inside a card and carries its own padding
          ladder — so the only thing keeping the page's one ask feeling like one
          ask across four places is that they share `PRESS`. */}
      <button
        onClick={onOpenSignup}
        className={`mt-6 w-full rounded-md bg-ink px-3 py-3 text-base font-medium text-paper transition-all duration-200 hover:opacity-90 sm:px-8 ${PRESS}`}
      >
        {PRICING_V2.cta}
      </button>

      <ul className="mt-7 space-y-3">
        {featuresFor(plan).map((feature) => (
          <li key={feature} className="flex items-start gap-3 text-sm text-ink">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
            <span className="leading-snug">{feature}</span>
          </li>
        ))}
      </ul>

      {/* Footnote, not a feature: one step down in size and a step back in
          colour from the bullets above, since it's there to be checked, not
          read.

          No heading over these rows. "Chat models" and "Image models" already
          label themselves; a heading above them would just announce the labels
          directly beneath it. */}
      <div className="mt-5 space-y-1 border-t border-ink/10 pt-4">
          {PRICING_V2.models.groups.map((group) => (
            <div key={group.kind} className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
              <span className="text-[10px] uppercase tracking-wide text-slate">
                {group.kind}
              </span>
              <span className="text-slate">{group.names.join(" · ")}</span>
            </div>
          ))}
      </div>
    </div>
  );
}
