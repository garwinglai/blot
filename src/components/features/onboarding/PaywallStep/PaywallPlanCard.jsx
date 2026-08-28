"use client";

import { PriceBlock } from "@/components/ui/PriceBlock";
import { PLANS } from "@/lib/billing/creditConfig";
import { PAYWALL } from "@/content/paywall";
import { PRICING_V2 } from "@/content/landing-v2";

const fmt = (n) => n.toLocaleString("en-US");

// One plan on the paywall. Deliberately shorter than the landing pricing card:
// the decision here is which plan, not whether Blot is worth it, so the feature
// list and the model list are left off.
// The switch is drawn in this card but owned by PaywallStep, so both cards move
// together.
export default function PaywallPlanCard({ planId, interval, onIntervalChange, busy, onSubscribe }) {
  const challengeTerm = interval === "semiannual";
  const config = PLANS[planId];
  const badge = PRICING_V2.plans.find((plan) => plan.planId === planId)?.badge;

  return (
    <div className="flex flex-col rounded-2xl border border-ink/10 bg-card p-6">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate">
        {config.label}
      </p>
      {badge ? <p className="mt-1 text-sm text-slate">{badge}</p> : null}

      <PriceBlock planId={planId} interval={interval} onIntervalChange={onIntervalChange} />

      <p className="mt-5 text-sm text-ink">
        <span className="font-semibold">{fmt(config.monthlyGrant)} credits</span> every month
      </p>

      <button
        type="button"
        onClick={() => onSubscribe(planId, interval)}
        disabled={!!busy}
        className="mt-5 w-full rounded-lg bg-plum px-4 py-3 text-sm font-medium text-on-plum transition-opacity duration-200 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy === planId ? "Opening checkout..." : challengeTerm ? PAYWALL.cta : PAYWALL.ctaPlain}
      </button>

      {/* Why the button just stopped saying "Start the challenge". Stays mounted
          and fades so flipping the switch never resizes the card. */}
      <p
        aria-hidden={challengeTerm}
        className={`mt-2 min-h-5 text-center text-xs text-slate transition-opacity duration-300 ${
          challengeTerm ? "opacity-0" : "opacity-100"
        }`}
      >
        {PAYWALL.monthlyNote}
      </p>
    </div>
  );
}
