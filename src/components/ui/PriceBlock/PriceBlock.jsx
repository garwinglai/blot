"use client";

import { priceOptionFor } from "@/lib/billing/creditConfig";
import { describePrice } from "@/lib/billing/priceDisplay";
import RollingNumber from "@/components/ui/RollingNumber";
import BillingIntervalSwitch from "@/components/ui/BillingIntervalSwitch";

/**
 * The price on a pricing card: a per-month headline that ROLLS between the two
 * intervals, and the switch that moves it.
 *
 * The switch lives here rather than above the cards because the term belongs to
 * the offer on this card — this card's Subscribe button charges on it.
 *
 * Nothing in this block changes height when the interval flips: the headline is
 * a fixed-width ticker and the saving fades in place. Everything below it
 * (credits, CTA, feature list) therefore holds still.
 *
 * `termLabel` is read off the SEMI-ANNUAL option on both intervals, so the line
 * exists to fade in rather than appearing from nothing. It carries the total
 * charge — the headline is per-month on both intervals, so without it the
 * amount that actually leaves the account is never shown before checkout.
 */
export default function PriceBlock({ planId, interval, onIntervalChange }) {
  const semi = priceOptionFor(planId, "semiannual");
  // Falls back to monthly when a plan has no semi-annual price configured, so a
  // half-configured plan still renders a number instead of vanishing.
  const option = priceOptionFor(planId, interval) || priceOptionFor(planId, "monthly");
  if (!option) return null;

  const { perMonth } = describePrice(option);
  const semiDesc = semi ? describePrice(semi) : null;
  const termLabel = semiDesc?.termLabel ?? null;


  return (
    <div className="mt-4">
      <div className="flex items-end gap-x-2">
        <RollingNumber
          value={perMonth}
          prefix="$"
          className="text-5xl font-semibold text-ink"
        />
        <span className="mb-1.5 text-base text-slate">/month</span>
      </div>

      {/* ⚠️ THE SAME LINE THE SWITCH USED TO CARRY, SHOWN STANDALONE WHEN THERE
          IS NO SWITCH. The headline is per-month on both terms so the two plans
          stay directly comparable, which means the amount that actually leaves
          the account is never on screen unless this says it. Leaving the total to
          Stripe's checkout page made it a surprise at the exact moment the reader
          was deciding to trust us.

          ⚠️ RESERVED ON BOTH INTERVALS, FADED NOT UNMOUNTED. Both cards flip
          together from one control above them, so a line that appeared and
          disappeared would shift the grid and everything under it on every
          toggle. min-h holds the row either way. */}
      {semi && !onIntervalChange ? (
        <p
          aria-hidden={option.interval !== "semiannual"}
          className={`mt-2 min-h-5 text-sm font-semibold text-plum transition-opacity duration-300 ${
            option.interval === "semiannual" ? "opacity-100" : "opacity-0"
          }`}
        >
          {termLabel}
        </p>
      ) : null}

      {semi && onIntervalChange ? (
        <div className="mt-4">
          <BillingIntervalSwitch
            value={option.interval}
            onChange={onIntervalChange}
            terms={termLabel}
          />
        </div>
      ) : null}
    </div>
  );
}
