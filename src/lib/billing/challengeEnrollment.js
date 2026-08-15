/**
 * Whether an account is IN the challenge, and when its term runs.
 *
 * Derived, not stored. There is no enrollment column and no migration behind
 * this — everything needed is already recorded:
 *
 *   started   = the day their FIRST Blot campaign actually spent
 *   term      = that day + 3 months
 *   qualified = the subscription began inside the account's own offer window,
 *               AND the first campaign went live within 30 days of subscribing
 *
 * ⚠️ The clock starts at the first campaign, NOT at checkout. The challenge asks
 * for three months of running ads, and a term counted from the card charge would
 * spend its first weeks on an account that hasn't connected Meta yet — time the
 * user can't use and we'd still hold them to.
 *
 * The launch deadline is what keeps that bounded. Without it a term could start
 * in month five of a prepaid six and end after the subscription lapsed, leaving
 * a refund claim open against money we no longer hold.
 *
 * The window check is what stops a lapsed subscriber from re-subscribing months
 * later and landing back in a challenge they already had: their new
 * subscription starts long after their window closed.
 *
 * Deliberately requires the CURRENT interval to be semi-annual. The challenge is
 * three months but the plan they buy is still the bi-annual one — that is the
 * fee we refund — and someone who downgrades to monthly is out of it.
 */

import { challengeExpiresAt, CHALLENGE_LAUNCH_DEADLINE_DAYS } from "./challengeEligibility";

export const CHALLENGE_TERM_MONTHS = 3;

const DAY_MS = 86400000;

/** The last moment a first campaign can go live and still start a term. */
export function challengeLaunchDeadline(subscriptionStartedAt) {
  if (!subscriptionStartedAt) return null;
  const started = new Date(subscriptionStartedAt).getTime();
  if (!Number.isFinite(started)) return null;
  return new Date(started + CHALLENGE_LAUNCH_DEADLINE_DAYS * DAY_MS).toISOString();
}

/**
 * Term end for a challenge that began at `startedAt`.
 *
 * Hand-rolled instead of `setMonth(+3)` for two reasons, both of which move a
 * refund deadline by days:
 *
 *   Overflow. Date's month arithmetic rolls over rather than clamping, so three
 *   months from Nov 30 becomes "Feb 30" and lands on Mar 2. A term end has to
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
 *   firstCampaignAt   — first day a Blot campaign actually spent (ISO), or null
 *                       when nothing has launched yet
 *   accountCreatedAt  — auth.users.created_at (ISO)
 *   force             — skip the qualification gates (see isForceEnrolled)
 * @returns {{ enrolled: boolean, pending: boolean, ended: boolean,
 *             startedAt: string|null, endsAt: string|null, daysLeft: number,
 *             launchBy: string|null }}
 *
 * FOUR outcomes, and the two middle ones exist because "not currently running a
 * term" covers two opposite situations:
 *
 *   pending — subscribed and qualified, first campaign not live. Reporting this
 *             as not enrolled tells someone who just paid that they aren't in
 *             the offer they just bought.
 *   ended   — the three months are up. ⚠️ This is the moment the refund becomes
 *             claimable and the terms require the user to reach out, so it must
 *             NOT collapse into "not in the challenge". It did once, which made
 *             the admin dashboard's "Refund owed" unreachable: every finished
 *             term vanished before anything could be owed on it.
 */
export function describeEnrollment(
  {
    interval,
    subscriptionStartedAt,
    firstCampaignAt = null,
    accountCreatedAt,
    force = false,
  } = {},
  now = Date.now()
) {
  const none = {
    enrolled: false,
    pending: false,
    ended: false,
    startedAt: null,
    endsAt: null,
    daysLeft: 0,
    launchBy: null,
  };

  // A forced account still gets REAL term math — only the qualification gates
  // below are skipped. Its term runs from whatever it actually has, so the
  // countdown and the term end are true dates rather than invented ones.
  const subscribedFrom = subscriptionStartedAt || (force ? accountCreatedAt : null);
  if (!subscribedFrom) return none;
  const subscribedMs = new Date(subscribedFrom).getTime();
  if (!Number.isFinite(subscribedMs)) return none;

  const launchBy = challengeLaunchDeadline(subscribedFrom);

  if (!force) {
    if (interval !== "semiannual") return none;
    // Did the subscription begin while the offer was still open to them?
    const offerClosedAt = challengeExpiresAt(accountCreatedAt);
    if (!offerClosedAt) return none;
    if (subscribedMs > new Date(offerClosedAt).getTime()) return none;
  }

  // No campaign live yet. Still in the offer while the launch deadline holds,
  // out of it the moment that passes — there is no term left to start.
  const launchByMs = launchBy ? new Date(launchBy).getTime() : null;
  const startedFrom = firstCampaignAt || (force ? subscribedFrom : null);
  if (!startedFrom) {
    if (!force && launchByMs && now > launchByMs) return none;
    return { ...none, pending: true, launchBy };
  }

  const startedMs = new Date(startedFrom).getTime();
  if (!Number.isFinite(startedMs)) return none;
  // Launched too late. The term would finish after the six months they prepaid,
  // so the challenge never starts rather than running past its own funding.
  if (!force && launchByMs && startedMs > launchByMs) return none;

  const endsAt = challengeTermEnd(startedFrom);
  if (!endsAt) return none;

  const endMs = new Date(endsAt).getTime();
  // A term that has run out stops counting down rather than going negative, but
  // it stays a challenge — `ended`, not gone. The refund is claimed AT the end
  // of it, so this is the one state where both the user and the admin table have
  // something they need to act on.
  const over = now >= endMs;
  return {
    enrolled: !over,
    pending: false,
    ended: over,
    startedAt: new Date(startedMs).toISOString(),
    endsAt,
    daysLeft: Math.max(0, Math.ceil((endMs - now) / DAY_MS)),
    launchBy,
  };
}
