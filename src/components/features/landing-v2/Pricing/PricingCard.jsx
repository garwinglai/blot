"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { PRICING_V2 } from "@/content/landing-v2";
import { PLANS, creditsMultipleLabel } from "@/lib/billing/creditConfig";
import { planCapacity } from "@/lib/billing/planCapacity";
import { PriceBlock } from "@/components/ui/PriceBlock";

const fmt = (n) => n.toLocaleString("en-US");

/**
 * The five bullets. Four volume claims with their counts derived from the
 * plan's credits, then the support tier — the one line that differs by tier for
 * a reason other than volume.
 *
 * Order must match PRICING_V2.volume exactly — the counts are positional, so a
 * line added there without its number here silently prints "0".
 */
function featuresFor(plan) {
  const capacity = planCapacity(plan.planId);
  const counts = capacity
    ? [capacity.campaigns, capacity.analyses, capacity.landingPages, capacity.adImages]
    : [];
  return [
    ...PRICING_V2.volume.map((line, i) => line.replace("{n}", fmt(counts[i] ?? 0))),
    plan.support,
  ].filter(Boolean);
}

// The switch is drawn in this card but owned by the section, so every card moves
// together — see the note on PricingV2.
export default function PricingCard({ plan, interval, onIntervalChange, onOpenSignup }) {
  const config = PLANS[plan.planId];
  const featured = !!plan.featured;
  // Why this plan is the one to pick. DERIVED from the plan table and floored, so
  // the wording can't drift from the credit counts printed right below it.
  const valueLabel = featured ? creditsMultipleLabel(plan.planId) : null;

  return (
    <div
      className={`relative flex w-full flex-col rounded-3xl border p-8 shadow-sm backdrop-blur-sm ${
        featured ? "border-plum/40 bg-white/80" : "border-ink/10 bg-white/60"
      }`}
    >
      {valueLabel ? (
        <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
          <span className="inline-flex whitespace-nowrap rounded-full bg-plum px-3.5 py-1.5 text-xs font-semibold text-cream shadow-md">
            {valueLabel}
          </span>
        </div>
      ) : null}

      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate">{config.label}</p>
      <p className="mt-1 text-sm text-slate">{plan.badge}</p>

      <PriceBlock planId={plan.planId} interval={interval} onIntervalChange={onIntervalChange} />

      {/* Deliberately unchanged by the interval — the grant is monthly either way,
          and that is the point the semi-annual buyer most needs to be sure of. */}
      <p className="mt-5 text-ink">
        <span className="font-semibold">{fmt(config.monthlyGrant)} credits</span> every month
      </p>

      {/* px-3 below sm, not px-8. The button is w-full and the label is centred,
          so horizontal padding here buys nothing visually — it only decides how
          much room the text gets. Keeping it tight is free headroom.

          It was a FIX before it was headroom. A 29-character label needed 273px
          at px-8 while the card hands it 246px at 360 and 261px at 375, so the
          CTA broke onto two lines on the two most common phone widths. The
          current label is 22 characters and needs 220px, which px-8 would also
          clear from 360 up — but not at 320, and not at the next label that
          grows. This has now been rewritten three times in a day; the padding
          stays low so the fourth one is a copy change and not a layout bug. */}
      <button
        onClick={onOpenSignup}
        className="mt-6 w-full rounded-md bg-coal px-3 py-3 text-base font-medium text-cream transition-all duration-200 hover:opacity-90 sm:px-8"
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

      {/* Footnote, not a feature. The model names used to be text-sm ink at the
          same weight as the bullets above, so the bottom of the card pulled as
          hard as the part that sells it. Everything here is one step down in
          size and a step back in colour — it's there to be checked, not read. */}
      <div className="mt-5 border-t border-ink/10 pt-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate/70">
          {PRICING_V2.models.label}
        </p>
        <div className="mt-2 space-y-1">
          {PRICING_V2.models.groups.map((group) => (
            <div key={group.kind} className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
              <span className="text-[10px] uppercase tracking-wide text-slate/70">
                {group.kind}
              </span>
              <span className="text-slate">{group.names.join(" · ")}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
