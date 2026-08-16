/**
 * Who the money-back challenge is offered to, and for how long.
 *
 * One rule, shared by every surface that shows the offer: the floating widget in
 * the app, the button on the billing page, the onboarding paywall. Written here
 * rather than in a component so the answer can't drift between them.
 *
 * TWO conditions, and both matter:
 *
 * 1. Never subscribed. Deliberately an ALLOWLIST of a single state, not "isn't
 *    currently paying". A lapsed subscriber reads as plan "free" too —
 *    markSubscriptionCanceled sets plan:"free" alongside status:"canceled" — so
 *    a "not active" test would re-offer a first-term refund to someone who
 *    already had their first term.
 *
 * 2. Inside their own window. The deadline is PER USER, counted from when they
 *    signed up, not a global date. That's what lets the offer run indefinitely
 *    as a program while the countdown each person sees is genuinely true: no
 *    date to extend, nothing to cancel, and a returning visitor never sees the
 *    same "1 day left" twice. It's derived from auth.users.created_at, so there
 *    is no column and no migration behind it.
 *
 * Because the window closes on its own, every surface stops offering the
 * challenge at the same moment without anyone switching it off.
 */

/** What a user_credits row says when the account has never had a subscription. */
export const NEVER_SUBSCRIBED = "inactive";

/** How long a new account has to take the offer. */
export const CHALLENGE_WINDOW_DAYS = 3;

/**
 * The numbers the published rules turn on. Here, not in a component and not
 * copied into the tracker, so the terms a user reads and the progress bar they
 * watch can never quote different targets.
 *
 * 60 of the term's ~91 days, NOT required consecutive. Two thirds of the term is
 * the same share the six-month version asked for (120 of ~182), so a stockout or
 * a slow fortnight still leaves the challenge winnable.
 */
export const RUN_DAYS_TARGET = 60;
// RAISED 3 -> 10 on 2026-08-15, an owner decision. The published terms now ask
// for $1,000 a month on Light and $2,000 on Pro; at 3x they asked for $300 and
// $600. This constant is the ONLY place that number lives — the terms modal, the
// in-app tracker and the admin sweep all derive from challengeSpendFloor below,
// so they move together or not at all.
//
// What it buys: at 3x a winner only had to return 0.33 on their spend, which let
// someone clear the floor without ever running the kind of budget the payback
// math needs. What it costs: a smaller advertiser can no longer take the
// challenge on the Light plan alone.
export const SPEND_FLOOR_MULTIPLE = 10;

/**
 * How long after subscribing they have to get a campaign live.
 *
 * The term is counted from the first campaign, not from checkout, so without a
 * deadline someone could launch in month five and hold a refund claim that lands
 * two months after their subscription lapsed. Thirty days keeps every term
 * finishing inside the six months they prepaid.
 */
export const CHALLENGE_LAUNCH_DEADLINE_DAYS = 30;

/**
 * The ad-spend floor for a term, in whole dollars.
 *
 * Rounded UP to the nearest hundred so the offer quotes $3,000 and $6,000 rather
 * than $2,990 and $5,990. A refund term is read as a promise, and an odd number
 * reads as arithmetic the reader is expected to check.
 *
 * Rounding up rather than down keeps it a true floor: the published number is
 * never less than the multiple the rules claim.
 */
export function challengeSpendFloor(subscriptionUsd) {
  if (!subscriptionUsd || subscriptionUsd <= 0) return 0;
  return Math.ceil((subscriptionUsd * SPEND_FLOOR_MULTIPLE) / 100) * 100;
}

/**
 * Nobody's window opens before this. Accounts that existed when the offer
 * shipped would otherwise be born expired, having never once been shown it.
 * Move this forward to re-open the offer to everyone.
 */
export const CHALLENGE_OPENS_AT = "2026-08-08T00:00:00.000Z";

const DAY_MS = 86400000;

/**
 * When this account's offer closes, as an ISO string. Null when we can't tell,
 * which the eligibility check treats as "no offer" rather than "forever".
 */
export function challengeExpiresAt(accountCreatedAt) {
  if (!accountCreatedAt) return null;
  const created = new Date(accountCreatedAt).getTime();
  if (!Number.isFinite(created)) return null;
  const opensAt = new Date(CHALLENGE_OPENS_AT).getTime();
  return new Date(Math.max(created, opensAt) + CHALLENGE_WINDOW_DAYS * DAY_MS).toISOString();
}

/**
 * @param {object} account — { plan, subscriptionStatus } from user_credits, plus
 *   accountCreatedAt from the auth user
 * @returns {boolean} true only for never-subscribed accounts still inside their window
 */
export function isChallengeEligible(
  { plan, subscriptionStatus, accountCreatedAt } = {},
  now = Date.now()
) {
  // Null on both columns is a brand new row, which is the eligible case — so the
  // defaults here have to match what the columns mean when unset.
  const neverSubscribed =
    (plan || "free") === "free" && (subscriptionStatus || NEVER_SUBSCRIBED) === NEVER_SUBSCRIBED;
  if (!neverSubscribed) return false;

  const expiresAt = challengeExpiresAt(accountCreatedAt);
  if (!expiresAt) return false;
  return now < new Date(expiresAt).getTime();
}
