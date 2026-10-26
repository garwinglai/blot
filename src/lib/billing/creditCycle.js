/**
 * Lazy credit maintenance — what two daily crons used to do, done when the person
 * actually shows up.
 *
 * WHY THIS ISN'T A CRON ANY MORE. `grant-credit-cycles` woke every day and walked
 * every live subscriber, calling Stripe for each one, whether or not that person
 * had opened Blot in a month. It is also how a subscription deleted in Stripe
 * errored once a day for two weeks before anyone noticed: nothing was wrong with
 * the code, the cron was just re-asking a dead question on a timer.
 *
 * The plan pool is use-it-or-lose-it, so granting into an account nobody is using
 * mostly funds credits that expire unspent. Granting on arrival is both cheaper
 * and more honest: the credits appear the moment they can be used.
 *
 * ⚠️ THE CHEAP GATE IS THE WHOLE DESIGN. This runs on every paid action, so the
 * common path must cost one indexed read and nothing else. Stripe is only called
 * when a credit cycle has genuinely lapsed, which is once a month per semi-annual
 * subscriber. Everyone else — monthly subscribers, trial users, free accounts —
 * returns before any network call.
 *
 * ⚠️ NEVER THROWS. A billing maintenance failure must not block the action the
 * user came here to do. Every path swallows and logs, exactly as the cron did.
 */

import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { grantMonthlyCredits, releaseMaturedReferralRewards } from "./credits";
import {
  planForStripePrice,
  intervalForStripePrice,
  billingIntervalFromPrice,
  nextCreditCycleEnd,
} from "./creditConfig";

/**
 * Walk cycle windows forward from `from` until one contains `now`. Normally this is
 * a single step — it only iterates further for someone who has been away for months,
 * which is now the expected case rather than a cron outage.
 *
 * Returns the CURRENT window, because the plan pool is reset (not accumulated):
 * granting each missed month in turn would just overwrite itself, so only the live
 * window matters. Capped so a corrupt date can't spin.
 */
export function currentCycleWindow(from, now) {
  let start = from;
  for (let i = 0; i < 24; i++) {
    const end = nextCreditCycleEnd(start);
    if (!end) return null;
    if (end > now) return { start, end };
    start = end;
  }
  return null;
}

/**
 * Grant the credit cycle this subscriber has reached, if any.
 *
 * Only semi-annual (and longer) subscribers can be due: a monthly subscriber's
 * grant rides `invoice.paid`, one invoice, one month. A stale `period_end` on a
 * monthly row means a renewal webhook was missed or is in flight, and granting
 * here would race it into a double month, so it is logged and left alone.
 *
 * @returns {Promise<{ granted: number, repaired: boolean, reason?: string }>}
 */
/**
 * ⚠️ A SUBSCRIPTION STRIPE DOES NOT KNOW IS ASKED ABOUT ONCE AN HOUR, NOT EVERY TURN (speed audit
 * 2026-10-11). A row whose id belongs to the other Stripe mode (a test subscription read with live
 * keys, or the reverse) failed the same lookup on every chat turn, 0.3-0.8s each. The row is left as
 * it is: it may be right for the other mode, and billing state is not this function's to rewrite.
 */
const UNKNOWN_SUB_TTL_MS = 60 * 60 * 1000;
const unknownSubs = new Map();
const unknownToStripe = (id) => (unknownSubs.get(id) || 0) > Date.now();
function markUnknownToStripe(err, userId) {
  const id = String(err?.message || "").match(/'([^']+)'/)?.[1];
  if (id) unknownSubs.set(id, Date.now() + UNKNOWN_SUB_TTL_MS);
  console.warn("[creditCycle] subscription unknown to Stripe, not asked again for an hour", { userId, id });
}

async function dripCreditCycle(row, now) {
  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return { granted: 0, repaired: false, reason: "billing not configured" };
  }

  const admin = createAdminClient();
  const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
  const item = sub.items?.data?.[0];
  const priceId = item?.price?.id;

  // Stripe's own recurring data FIRST. This gate decides whether a subscriber is
  // dripped at all, so an interval that mis-resolves to "monthly" here means a
  // semi-annual subscriber never receives months 2 through 6.
  const interval =
    billingIntervalFromPrice(item?.price)
    || intervalForStripePrice(priceId)
    || sub.metadata?.interval
    || "monthly";

  if (interval === "monthly") {
    console.warn(
      `[creditCycle] monthly sub ${row.stripe_subscription_id} has an expired credit cycle `
        + `(period_end ${row.period_end}) — check for a missed invoice.paid.`,
    );
    return { granted: 0, repaired: false, reason: "monthly" };
  }

  // Only drip INSIDE a term the user has already paid for. Past the term end the
  // renewal invoice (or a cancellation) is the event that decides what happens
  // next, and it isn't ours to pre-empt.
  const termEnd = item?.current_period_end ?? sub.current_period_end;
  if (!termEnd || new Date(termEnd * 1000) <= now) return { granted: 0, repaired: false, reason: "term over" };
  if (!["active", "trialing", "past_due"].includes(sub.status)) {
    return { granted: 0, repaired: false, reason: `stripe status ${sub.status}` };
  }

  // Repair a period_end that can't be a monthly credit cycle. The credit cycle always
  // runs one month from period_start, so anything past that is a billing date that
  // leaked into the wrong column. Clamp it and stop WITHOUT granting — the corrected
  // date may still be in the future, and granting would hand out an unreached cycle.
  let periodEnd = row.period_end;
  let repaired = false;
  const anchor = row.period_start ? new Date(row.period_start) : null;
  const expectedEnd = anchor ? nextCreditCycleEnd(anchor) : null;
  const storedEnd = periodEnd ? new Date(periodEnd) : null;
  if (expectedEnd && (!storedEnd || storedEnd > expectedEnd)) {
    await admin
      .from("user_credits")
      .update({ period_end: expectedEnd.toISOString(), updated_at: new Date().toISOString() })
      .eq("user_id", row.user_id);
    console.warn(
      `[creditCycle] repaired credit cycle for ${row.user_id}: `
        + `${periodEnd} -> ${expectedEnd.toISOString()} (anchor ${row.period_start})`,
    );
    repaired = true;
    if (expectedEnd > now) return { granted: 0, repaired, reason: "not due" };
    periodEnd = expectedEnd.toISOString();
  }

  if (!periodEnd || new Date(periodEnd) > now) return { granted: 0, repaired, reason: "not due" };

  const window = currentCycleWindow(new Date(periodEnd), now);
  if (!window) return { granted: 0, repaired, reason: "no resolvable cycle window" };

  // Never let a cycle claim to run past the term it was paid for.
  const cycleEnd = new Date(Math.min(window.end.getTime(), termEnd * 1000));

  // Plan from Stripe, not our row — a scheduled plan change lands on the subscription
  // first, and the grant has to match what they're actually on.
  const plan = planForStripePrice(priceId) || sub.metadata?.plan || row.plan;

  const granted = await grantMonthlyCredits({
    userId: row.user_id,
    plan,
    periodStart: window.start.toISOString(),
    periodEnd: cycleEnd.toISOString(),
    // Idempotent per cycle: two concurrent requests through the gate can't double-grant.
    cycleMarker: `cycle:${row.stripe_subscription_id}:${window.start.toISOString()}`,
  });

  return { granted, repaired };
}

/**
 * Bring this user's credits up to date before anything is spent.
 *
 * Two jobs, both formerly crons: grant the plan cycle they have reached, and release
 * any referral reward of theirs whose hold has elapsed. Both are idempotent and both
 * are scoped to ONE user, so the work is proportional to who is actually here.
 *
 * ⚠️ Call this BEFORE the out-of-credits check, never after. A subscriber whose cycle
 * rolled over while they were away would otherwise be told they are out of credits in
 * the same request that was about to grant them.
 *
 * @param {string} userId
 * @param {object} supabase - the caller's client; the own-row read is RLS-safe
 * @returns {Promise<{ granted: number, released: number }>} best-effort counters
 */
export async function settleCreditCycle(userId, supabase) {
  const result = { granted: 0, released: 0 };
  if (!userId || !supabase) return result;

  try {
    const { data: row } = await supabase
      .from("user_credits")
      .select("user_id, plan, period_start, period_end, stripe_subscription_id, subscription_status")
      .eq("user_id", userId)
      .maybeSingle();

    // The cheap gate. A free or trial account, a cancelled one, or anyone whose
    // cycle has not lapsed stops here, having cost one indexed read.
    const due =
      row
      && row.plan
      && row.plan !== "free"
      && ["active", "canceling"].includes(row.subscription_status)
      && row.stripe_subscription_id
      && row.period_end
      && new Date(row.period_end) <= new Date();

    if (due && !unknownToStripe(row.stripe_subscription_id)) {
      const { granted } = await dripCreditCycle({ ...row, user_id: userId }, new Date());
      result.granted = granted;
    }
  } catch (err) {
    // Billing maintenance must never be the reason an action fails.
    console.error("[creditCycle] drip failed:", err?.message);
    if (err?.code === "resource_missing" || /No such subscription/i.test(err?.message || "")) markUnknownToStripe(err, userId);
  }

  try {
    // Scoped to this user as the REFERRER: the reward is theirs, and it only matters
    // to them while they are here to spend it.
    const { released } = await releaseMaturedReferralRewards(new Date(), { referrerId: userId });
    result.released = released;
  } catch (err) {
    console.error("[creditCycle] referral release failed:", err?.message);
  }

  return result;
}
