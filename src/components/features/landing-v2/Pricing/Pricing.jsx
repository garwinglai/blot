import { PRICING_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import PricingCard from "./PricingCard";
import HighlightText from "../HighlightText";

const fmt = (n) => n.toLocaleString("en-US");

export default function PricingV2({ onOpenSignup }) {
  return (
    <section
      id="pricing"
      className="relative z-20 scroll-mt-24 bg-paper px-6 py-16 md:py-28"
    >
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate">
          {PRICING_V2.eyebrow}
        </p>
        <h2 className="mt-3 text-3xl md:text-4xl font-semibold text-ink tracking-[-0.02em]">
          {PRICING_V2.heading}
        </h2>
        <p className="mt-4 text-base md:text-lg font-semibold text-ink">
          <HighlightText
            text={PRICING_V2.subhead.replace("{signup}", fmt(SIGNUP_GRANT))}
            accent={`${fmt(SIGNUP_GRANT)} credits`}
          />
        </p>
      </div>

      {/* gap-10 stacked: the Pro card's "+15,000 credits" ribbon hangs above
          its own top edge, and at gap-6 it crowded the card above it. */}
      <div className="mx-auto mt-12 grid max-w-4xl items-start gap-10 md:grid-cols-2 md:gap-6">
        {PRICING_V2.plans.map((plan) => (
          <PricingCard key={plan.planId} plan={plan} onOpenSignup={onOpenSignup} />
        ))}
      </div>

      <p className="mx-auto mt-8 max-w-2xl text-center text-sm leading-relaxed text-slate">
        {PRICING_V2.usageNote}
      </p>
    </section>
  );
}
