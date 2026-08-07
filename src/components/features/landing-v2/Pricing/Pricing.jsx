"use client";

import { useState } from "react";
import { PRICING_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT, MIN_SEMIANNUAL_SAVINGS_PCT } from "@/lib/billing/creditConfig";
import BillingIntervalToggle from "@/components/ui/BillingIntervalToggle";
import PricingCard from "./PricingCard";
import HighlightText from "../HighlightText";

const fmt = (n) => n.toLocaleString("en-US");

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

      <div className="mt-8 flex flex-col items-center gap-2.5">
        <BillingIntervalToggle
          value={billingInterval}
          onChange={setBillingInterval}
          savingsPct={MIN_SEMIANNUAL_SAVINGS_PCT}
        />
        {/* Only means anything on the semi-annual view, but it stays mounted and
            fades so the cards below don't jump up a line on every flip. */}
        <p
          aria-hidden={billingInterval !== "semiannual"}
          className={`min-h-5 text-sm text-slate transition-opacity duration-300 ${
            billingInterval === "semiannual" ? "opacity-100" : "opacity-0"
          }`}
        >
          {PRICING_V2.intervalNote}
        </p>
      </div>

      {/* gap-10 stacked: the Pro card's value pill hangs above its own top edge,
          and at gap-6 it crowds the card above it. Side by side there's no card
          above, so md drops back to gap-6. */}
      <div className="mx-auto mt-10 grid max-w-4xl items-start gap-10 md:grid-cols-2 md:gap-6">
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
