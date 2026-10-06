"use client";

import { useState } from "react";
import { PRICING_V2 } from "@/content/landing-v2";
import PricingCard from "./PricingCard";
import DoneForYouCard from "./DoneForYouCard";
import IntervalToggle from "@/components/ui/IntervalToggle";

/**
 * The billing term is chosen once, above the cards, and driven into both:
 * IntervalToggle is one shared piece of state, so flipping either card's
 * switch flips them both and comparing the two plans is always a comparison
 * of the same term.
 *
 * ⚠️ Opens on the six-month term, not monthly, since the semi-annual price is
 * the cheaper per-month number and both totals are printed in full inside the
 * card, so nothing is hidden by starting on it.
 */
export default function PricingV2({ onOpenSignup }) {
  const [billingInterval, setBillingInterval] = useState("semiannual"); // named to avoid shadowing the global setInterval

  return (
    <section
      className="relative z-20 bg-paper px-6 py-16 md:py-28"
    >
      {/* ⚠️ The anchor is the heading block, not the section. Anchoring the
          <section> instead would land the scroll on the section's padding
          (py-28) rather than the heading, arriving on empty paper with the
          heading barely in frame. #pricing still resolves the same either
          way, so the nav link, the FAQ link and any external deep link are
          unchanged. */}
      <div id="pricing" className="mx-auto max-w-2xl scroll-mt-24 text-center">
        {/* Heading over subhead: a reader at a pricing section is asking what
            it costs and what happens if they hate it, and those are the two
            lines that answer, in that order. The signup credit grant is still
            stated on both cards in PricingCard, not here. */}
        <h2 className="text-3xl md:text-4xl font-semibold text-ink tracking-[-0.02em]">
          {PRICING_V2.heading}
        </h2>
        {/* text-ink/80, not text-slate: this is the line that answers "what
            happens if I hate it", and a reassurance nobody reads is not a
            reassurance. */}
        <p className="mt-3 text-[15px] font-medium text-ink/80 md:text-base">
          {PRICING_V2.subhead}
        </p>
        <IntervalToggle value={billingInterval} onChange={setBillingInterval} />
      </div>

      {/* gap-10 stacked: the Pro card's value pill hangs above its own top edge,
          and at gap-6 it crowds the card above it. Side by side there's no card
          above, so lg drops back to gap-6. Three across only from lg: at md
          width three cards squeeze the $ headline and wrap every bullet. */}
      <div className="mx-auto mt-12 grid max-w-6xl items-start gap-10 lg:grid-cols-3 lg:gap-6">
        {PRICING_V2.plans.map((plan) => (
          <PricingCard
            key={plan.planId}
            plan={plan}
            interval={billingInterval}
            onOpenSignup={onOpenSignup}
          />
        ))}
        <DoneForYouCard />
      </div>
    </section>
  );
}
