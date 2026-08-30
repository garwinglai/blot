"use client";

import { useState } from "react";
import { PRICING_V2 } from "@/content/landing-v2";
import PricingCard from "./PricingCard";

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
        {/* Heading over subhead, where this was one heading carrying the signup
            grant ("Join and get 3,000 credits to try"). The grant has not been
            dropped — PricingCard still states it on both cards — it just stopped
            being the headline of the section. A reader at a pricing section is
            asking what it costs and what happens if they hate it, and those are
            the two lines that answer, in that order.

            ⚠️ HighlightText and the {signup} token are gone from here with it.
            The heading is now a plain string, so there is nothing to interpolate
            and nothing that can silently lose its plum accent by an edit
            breaking a substring match. */}
        <h2 className="mt-3 text-3xl md:text-4xl font-semibold text-ink tracking-[-0.02em]">
          {PRICING_V2.heading}
        </h2>
        {/* ⚠️ THIS LINE PROMISES SOMETHING BILLING DOES NOT DO YET — see the
            warning on PRICING_V2.subhead. Stripe creates an active subscription,
            not a trialing one; what exists is a 7-day refund window and a free
            credit grant. */}
        <p className="mt-3 text-[15px] text-slate md:text-base">
          {PRICING_V2.subhead}
        </p>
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
