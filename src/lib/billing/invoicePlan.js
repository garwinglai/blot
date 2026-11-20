/**
 * Which plan and billing interval a Stripe invoice is for, and the CREDIT cycle it starts.
 * Shared by the webhook (invoice.paid) and the checkout confirmation, so whichever lands first
 * writes the same cycle.
 *
 * ⚠️ ONE PLACE FOR THE CREDIT CYCLE (pre-launch audit 2026-10-11). The confirmation wrote the
 * invoice line's 6-month end for a semi-annual buyer, and when it landed before the webhook the
 * payment dedup kept it: one month of credits for six months, and the month 2-6 grants never fired.
 */
import {
  planForStripePrice,
  intervalForStripePrice,
  billingIntervalFromPrice,
  nextCreditCycleEnd,
  PAID_PLAN_IDS,
} from "./creditConfig";

/**
 * PLAN and INTERVAL are resolved independently, each down its own fallback
 * chain. If the branch that recognises the plan also fixed the interval, a null
 * interval lookup would default to monthly before the metadata fallback ran.
 *
 * Interval order: Stripe's own recurring data (authoritative, config-free),
 * then our price-id map, then the metadata checkout stamped on the
 * subscription. Only if all three are silent do we assume monthly.
 */
export function resolvePlanAndInterval(price, metadata) {
  return {
    plan: planForStripePrice(price?.id) || metadata?.plan || null,
    interval:
      billingIntervalFromPrice(price)
      || intervalForStripePrice(price?.id)
      || metadata?.interval
      || "monthly",
  };
}

/**
 * Which plan AND billing interval an invoice is for. A create/renewal invoice has
 * one plan line; a proration invoice (upgrade) carries both the old (credit) and
 * new (charge) price lines, so we fall back to the subscription's CURRENT price,
 * then its metadata. (Only create/cycle actually grant credits, so the value only
 * has to be right there — but this stays correct for all reasons.)
 *
 * The interval matters because it decides how far out the CREDIT cycle runs: a
 * semi-annual invoice's line period is 6 months, and storing that as the credit
 * period would hand the user one grant to cover half a year.
 */
export async function resolveInvoicePlan(stripe, inv, { currentPlan = null } = {}) {
  let found = null; // the interval, kept even when the plan didn't resolve
  const subId = typeof inv.subscription === "string" ? inv.subscription : inv.subscription?.id;
  if (subId) {
    try {
      const sub = await stripe.subscriptions.retrieve(subId);
      const { plan, interval } = resolvePlanAndInterval(sub.items?.data?.[0]?.price, sub.metadata);
      if (plan) return { plan, interval };
      found = interval;
    } catch { /* fall through to the line scan */ }
  }
  for (const line of inv.lines?.data || []) {
    // Newer Stripe API versions moved the price off the line item and into
    // `pricing.price_details`, so read both rather than silently seeing nothing.
    const price = line.price || (line.pricing?.price_details?.price
      ? { id: line.pricing.price_details.price }
      : null);
    const { plan, interval } = resolvePlanAndInterval(price, null);
    if (plan) return { plan, interval };
    found = found || interval;
  }
  // ⚠️ NEVER GUESS THE BIGGEST PLAN. This used to return "pro" here, so any price
  // the config didn't know (a grandfathered price, a recreated one, an unset
  // STRIPE_PRICE_*) paid out Pro's credits: a $59 Light renewal granted 6,000
  // credits and relabelled the account Pro (2026-11-19). The plan the customer is
  // already on is the truth for a renewal. With no plan at all, null: the payment
  // is still recorded and nothing is granted until someone looks.
  const plan = PAID_PLAN_IDS.includes(currentPlan) ? currentPlan : null;
  return { plan, interval: found || "monthly" };
}

/**
 * The credit cycle an invoice starts: about a month, whatever the billing interval. A monthly
 * line's own period is the cycle; a semi-annual line spans six months, so its cycle is one month
 * from the start and the next five are granted as credits are read (creditCycle.js). Pure.
 * @returns {{ start: Date, end: Date|null }}
 */
export function invoiceCreditCycle(line, interval) {
  const start = line?.period?.start ? new Date(line.period.start * 1000) : new Date();
  const end = interval !== "semiannual" && line?.period?.end ? new Date(line.period.end * 1000) : nextCreditCycleEnd(start);
  return { start, end };
}
