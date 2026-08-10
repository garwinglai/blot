/**
 * Whether an account is IN the challenge, and when its term runs.
 *
 * Derived, not stored. There is no enrollment column and no migration behind
 * this — everything needed is already recorded:
 *
 *   started   = the Stripe subscription's start_date
 *   term      = start + 6 months (the first bi-annual period)
 *   qualified = the subscription began inside the account's own offer window
 *
 * That last check is what stops a lapsed subscriber from re-subscribing months
 * later and landing back in a challenge they already had: their new
 * subscription starts long after their window closed.
 *
 * Deliberately requires the CURRENT interval to be semi-annual. Monthly plans
 * were dropped from the challenge, and someone who downgrades to monthly is out
 * of it — which is what the terms say.
 */

import { challengeExpiresAt } from "./challengeEligibility";

export const CHALLENGE_TERM_MONTHS = 6;

/**
 * First-term end for a subscription that began at `startedAt`.
 *
 * Hand-rolled instead of `setMonth(+6)` for two reasons, both of which move a
 * refund deadline by days:
 *
 *   Overflow. Date's month arithmetic rolls over rather than clamping, so six
 *   months from Aug 31 becomes "Feb 31" and lands on Mar 3. A term end has to
 *   be the last day of February.
 *
 *   Timezone. setMonth works in LOCAL time, so on a server west of UTC the same
 *   call also slides across a day boundary and a DST change.
 */
export function challengeTermEnd(startedAt) {
  if (!startedAt) return null;
  const start = new Date(startedAt);
  if (Number.isNaN(start.getTime())) return null;

  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + CHALLENGE_TERM_MONTHS;
  // Day 0 of the following month is the last day of the target one.
  const lastDayOfTarget = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const end = new Date(start.getTime()); // keeps the time of day
  end.setUTCFullYear(year, month, Math.min(start.getUTCDate(), lastDayOfTarget));
  return end.toISOString();
}

/**
 * Accounts forced into the challenge regardless of what they pay, as a
 * comma-separated list of user ids in CHALLENGE_FORCE_ENROLL.
 *
 * This exists so the tracker can be exercised against REAL campaign data on a
 * real account, which is the only way to see what it does at 0 rules met, at 2,
 * with an estimated valuation, and so on. The alternative was buying a $599
 * semi-annual term to look at a progress bar.
 *
 * Deliberately an env var and not a column: a switch with no schema behind it
 * cannot be flipped by anything except a deploy, can't leak into a user-facing
 * surface, and is removed by deleting one line of config. It grants no credits,
 * changes no plan, and touches no money — the ONLY thing it changes is whether
 * the tracker draws.
 *
 * Server-only. Never expose this to the client or read it in a component.
 */
export function isForceEnrolled(userId) {
  if (!userId) return false;
  return (process.env.CHALLENGE_FORCE_ENROLL || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(userId);
}

/**
 * @param {object} account
 *   interval          — "monthly" | "semiannual", the plan they're on NOW
 *   subscriptionStartedAt — Stripe subscription start_date (ISO)
 *   accountCreatedAt  — auth.users.created_at (ISO)
 *   force             — skip the two qualification gates (see isForceEnrolled)
 * @returns {{ enrolled: boolean, startedAt: string|null, endsAt: string|null, daysLeft: number }}
 */
export function describeEnrollment(
  { interval, subscriptionStartedAt, accountCreatedAt, force = false } = {},
  now = Date.now()
) {
  const none = { enrolled: false, startedAt: null, endsAt: null, daysLeft: 0 };

  // A forced account still gets REAL term math — only the two qualification gates
  // below are skipped. Its term runs from whatever subscription it does have, or
  // from signup if it has none, so the countdown and the term end are true dates
  // rather than invented ones.
  const startedFrom = subscriptionStartedAt || (force ? accountCreatedAt : null);
  if (!startedFrom) return none;
  const startedMs = new Date(startedFrom).getTime();
  if (!Number.isFinite(startedMs)) return none;

  if (!force) {
    if (interval !== "semiannual") return none;
    // Did the subscription begin while the offer was still open to them?
    const offerClosedAt = challengeExpiresAt(accountCreatedAt);
    if (!offerClosedAt) return none;
    if (startedMs > new Date(offerClosedAt).getTime()) return none;
  }

  const endsAt = challengeTermEnd(startedFrom);
  if (!endsAt) return none;

  const endMs = new Date(endsAt).getTime();
  // A term that has already run out is not an active challenge. The refund is
  // claimed AT the end of it, so the tracker stops counting down rather than
  // going negative.
  return {
    enrolled: now < endMs,
    startedAt: new Date(startedMs).toISOString(),
    endsAt,
    daysLeft: Math.max(0, Math.ceil((endMs - now) / 86400000)),
  };
}
