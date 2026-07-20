import { PRICING_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import PricingCard from "./PricingCard";

const fmt = (n) => n.toLocaleString("en-US");

export default function PricingV2({ onOpenSignup }) {
  return (
    <section
      id="pricing"
      className="relative z-20 scroll-mt-24 bg-paper px-6 py-20 md:py-28"
    >
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate">
          {PRICING_V2.eyebrow}
        </p>
        <h2 className="mt-3 text-3xl md:text-4xl font-semibold text-ink tracking-[-0.02em]">
          {PRICING_V2.heading}
        </h2>
        <p className="mt-4 text-base text-slate">{PRICING_V2.subhead}</p>
      </div>

      <div className="mx-auto mt-12 grid max-w-4xl items-start gap-6 md:grid-cols-2">
        {PRICING_V2.plans.map((plan) => (
          <PricingCard key={plan.planId} plan={plan} onOpenSignup={onOpenSignup} />
        ))}
      </div>

      <p className="mt-8 text-center text-xs text-slate">
        {PRICING_V2.footnote.replace("{signup}", fmt(SIGNUP_GRANT))}
      </p>
    </section>
  );
}
