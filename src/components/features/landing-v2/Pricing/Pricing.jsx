"use client";

import { useState } from "react";
import { PRICING_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import PricingCard from "./PricingCard";
import HighlightText from "../HighlightText";

const fmt = (n) => n.toLocaleString("en-US");

/**
 * The interval switch is DRAWN in every card but there is only ONE of it — the
 * state lives here and every card reads and writes it. Flipping any switch flips
 * them all, so comparing the two plans is always a comparison of the same term
 * and nobody has to click twice to see both discounted prices.
 *
 * Opens on monthly: the price a visitor lands on has to be the one they'd pay
 * without committing to six months.
 */
export default function PricingV2({ onOpenSignup }) {
  const [billingInterval, setBillingInterval] = useState("monthly"); // named to avoid shadowing the global setInterval

  return (
    <section
      id="pricing"
      className="relative z-20 scroll-mt-24 bg-paper px-6 py-16 md:py-28"
    >
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate">
          {PRICING_V2.eyebrow}
        </p>
        {/* One heading, not a heading over a subhead. The section still needs an
            h2 — dropping it outright would leave the pricing section with no
            title at all, for a reader and for a screen reader both. */}
        <h2 className="mt-3 text-3xl md:text-4xl font-semibold text-ink tracking-[-0.02em]">
          {PRICING_V2.headingLead}
          {/* Forced break on phones only, hidden from md where the whole line
              fits. The space after it is what joins the two halves back into one
              line once the br is display:none. */}
          <br className="md:hidden" />{" "}
          <HighlightText
            text={PRICING_V2.heading.replace("{signup}", fmt(SIGNUP_GRANT))}
            accent={`${fmt(SIGNUP_GRANT)} credits`}
          />
        </h2>
      </div>

      {/* gap-10 stacked: the Pro card's value pill hangs above its own top edge,
          and at gap-6 it crowds the card above it. Side by side there's no card
          above, so md drops back to gap-6. */}
      <div className="mx-auto mt-12 grid max-w-4xl items-start gap-10 md:grid-cols-2 md:gap-6">
        {PRICING_V2.plans.map((plan) => (
          <PricingCard
            key={plan.planId}
            plan={plan}
            interval={billingInterval}
            onIntervalChange={setBillingInterval}
            onOpenSignup={onOpenSignup}
          />
        ))}
      </div>
    </section>
  );
}
