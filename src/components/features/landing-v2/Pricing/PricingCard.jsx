"use client";

import { CheckIcon } from "@heroicons/react/24/solid";
import { PRICING_V2 } from "@/content/landing-v2";
import { PLANS, creditsMultipleLabel } from "@/lib/billing/creditConfig";
import { PriceBlock } from "@/components/ui/PriceBlock";

const fmt = (n) => n.toLocaleString("en-US");

export default function PricingCard({ plan, interval = "monthly", onOpenSignup }) {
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

      <PriceBlock planId={plan.planId} interval={interval} />

      {/* Deliberately unchanged by the interval — the grant is monthly either way,
          and that is the point the semi-annual buyer most needs to be sure of. */}
      <p className="mt-3 text-ink">
        <span className="font-semibold">{fmt(config.monthlyGrant)} credits</span> every month
      </p>

      <button
        onClick={onOpenSignup}
        className="mt-6 w-full rounded-lg bg-coal px-8 py-3 text-base font-medium text-cream transition-all duration-200 hover:opacity-90"
      >
        {PRICING_V2.cta}
      </button>

      <ul className="mt-7 space-y-3">
        {[...plan.useCases, ...PRICING_V2.sharedFeatures].map((feature) => (
          <li key={feature} className="flex items-start gap-3 text-sm text-ink">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
            <span className="leading-snug">{feature}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6 border-t border-ink/10 pt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate">
          {PRICING_V2.models.label}
        </p>
        <div className="mt-3 space-y-1.5">
          {PRICING_V2.models.groups.map((group) => (
            <div key={group.kind} className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="text-xs font-medium uppercase tracking-wide text-slate">
                {group.kind}
              </span>
              <span className="font-medium text-ink">{group.names.join(" · ")}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
