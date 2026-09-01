"use client";

import { useState } from "react";
import { PRICING_V2 } from "@/content/landing-v2";
import PricingCard from "./PricingCard";
import IntervalToggle from "@/components/ui/IntervalToggle";

/**
 * ⚠️ THE TERM IS CHOSEN ONCE, ABOVE THE CARDS. The state has always lived here
 * and driven both cards together; it used to be DRAWN inside each card, which
 * meant one choice rendered twice. IntervalToggle is that same state with one
 * control, and the cards now only display the term they are given.
 *
 * ⚠️ IT OPENS ON THE SIX-MONTH TERM. It opened on monthly, on the reasoning that
 * the first price a visitor sees should be the one they pay without committing.
 * That is a fair principle and it costs more than it buys here: the semi-annual
 * price is the cheaper per-month number AND both totals are printed in full
 * inside the card, so nothing is hidden by starting on it. A visitor landing on
 * the higher of two prices we offer is an odd way to open.
 *
 * The interval switch is DRAWN in every card but there is only ONE of it — the
 * state lives here and every card reads and writes it. Flipping any switch flips
 * them all, so comparing the two plans is always a comparison of the same term
 * and nobody has to click twice to see both discounted prices.
 */
export default function PricingV2({ onOpenSignup }) {
  const [billingInterval, setBillingInterval] = useState("semiannual"); // named to avoid shadowing the global setInterval

  return (
    <section
      className="relative z-20 bg-paper px-6 py-16 md:py-28"
    >
      {/* ⚠️ THE ANCHOR IS THE HEADING BLOCK, NOT THE SECTION. With id+scroll-mt-24
          on the <section>, scrolling to #pricing landed the section's TOP EDGE
          96px down the viewport — and the section's own py-28 then pushed
          "Simple Pricing" a further 112px below that, so the link arrived on
          ~200px of empty paper with the heading barely in frame. Anchoring the
          heading block instead skips the padding on the way in and keeps it in
          normal flow on the way past. #pricing still resolves, so the nav link,
          the FAQ link and any external deep link are unchanged. */}
      <div id="pricing" className="mx-auto max-w-2xl scroll-mt-24 text-center">
        {/* Heading over subhead, where this was one heading carrying the signup
            grant ("Join and get free credits to try"). The grant has not been
            dropped — PricingCard still states it on both cards — it just stopped
            being the headline of the section. A reader at a pricing section is
            asking what it costs and what happens if they hate it, and those are
            the two lines that answer, in that order.

            ⚠️ HighlightText and the {signup} token are gone from here with it.
            The heading is now a plain string, so there is nothing to interpolate
            and nothing that can silently lose its plum accent by an edit
            breaking a substring match. */}
        <h2 className="text-3xl md:text-4xl font-semibold text-ink tracking-[-0.02em]">
          {PRICING_V2.heading}
        </h2>
        {/* ⚠️ THIS LINE PROMISES SOMETHING BILLING DOES NOT DO YET — see the
            warning on PRICING_V2.subhead. Stripe creates an active subscription,
            not a trialing one; what exists is a 7-day refund window and a free
            credit grant. */}
        {/* ⚠️ text-ink/80, NOT text-slate. This is the line that answers "what
            happens if I hate it", and at slate it was the dimmest thing in the
            section — quieter than the plan badges, quieter than the interval
            labels. A reassurance nobody reads is not a reassurance. */}
        <p className="mt-3 text-[15px] font-medium text-ink/80 md:text-base">
          {PRICING_V2.subhead}
        </p>
        <IntervalToggle value={billingInterval} onChange={setBillingInterval} />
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
            onOpenSignup={onOpenSignup}
          />
        ))}
      </div>
    </section>
  );
}
