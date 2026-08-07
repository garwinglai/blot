/**
 * What a requested plan/interval change actually IS, worked out from the live
 * Stripe subscription.
 *
 * This exists so the quote and the charge can never describe different things.
 * The confirm modal shows the user a dollar amount fetched from Stripe, and then
 * a second request performs the change — if those two built their Stripe params
 * separately, a drift between them would mean quoting one price and taking
 * another. Both go through here.
 */

import {
  BILLING_INTERVALS,
  planRank,
  priceOptionFor,
  intervalForStripePrice,
} from "./creditConfig";

/** Longer commitment ranks higher, so it reads like planRank. */
const intervalRank = (i) => BILLING_INTERVALS.indexOf(i);

/**
 * @param {object} args
 * @param {object} args.sub — a retrieved Stripe subscription
 * @param {string} args.currentPlan — our plan id for that subscription
 * @param {string} [args.targetPlan] — omit to keep the current tier
 * @param {string} [args.targetInterval] — omit to keep the current interval
 */
export function resolvePlanChange({ sub, currentPlan, targetPlan, targetInterval }) {
  const item = sub.items.data[0];
  const currentInterval =
    intervalForStripePrice(item.price?.id) || sub.metadata?.interval || "monthly";

  // Omitting a field means "keep what I'm on", so a caller can change tier,
  // interval, or both without restating the other.
  const plan = targetPlan ?? currentPlan;
  const interval = targetInterval ?? currentInterval;
  const option = priceOptionFor(plan, interval);

  // More commitment happens NOW and is prorated; less waits for period end. Tier
  // decides first — a tier drop is a downgrade however the interval moves, so we
  // never charge immediately for a change that's partly a step down.
  const planDelta = planRank(plan) - planRank(currentPlan);
  const direction =
    planDelta !== 0 ? planDelta : intervalRank(interval) - intervalRank(currentInterval);

  return {
    itemId: item.id,
    currentInterval,
    plan,
    interval,
    option,
    priceId: option?.stripePriceId || null,
    direction,
    /** True when the change takes effect (and is charged) right away. */
    immediate: direction > 0,
    /** True when the billing interval itself is moving. */
    intervalChanging: interval !== currentInterval,
    /** True when nothing was actually asked to change. */
    unchanged: plan === currentPlan && interval === currentInterval,
  };
}

/**
 * The subscription mutation for an immediate change — shared verbatim between the
 * preview and the real update.
 *
 * `billing_cycle_anchor: "now"` only when the INTERVAL moves. Without it Stripe
 * keeps the subscription's original anniversary and prorates the new price into
 * whatever window is left before the next point on that grid: a monthly plan
 * anchored to the 7th, switched to bi-annual in August, got a FOUR month first
 * term at the 6-month rate. With it, the term is a full one starting today.
 *
 * It must stay conditional — on a same-interval tier upgrade the anchor is
 * already correct, and resetting it would end the month the user paid for and
 * bill a fresh full month on the spot.
 */
export function immediateChangeParams({ itemId, priceId, intervalChanging }) {
  return {
    items: [{ id: itemId, price: priceId }],
    proration_behavior: "always_invoice",
    ...(intervalChanging && { billing_cycle_anchor: "now" }),
  };
}
