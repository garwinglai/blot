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
 * The two numbers the published rules turn on. Here, not in a component and not
 * copied into the tracker, so the terms a user reads and the progress bar they
 * watch can never quote different targets.
 */
export const RUN_DAYS_TARGET = 120;
export const SPEND_FLOOR_MULTIPLE = 3;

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
