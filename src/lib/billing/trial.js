/**
 * The 7-day free trial: when it started, when it ends, and whether it is over.
 *
 * PURE. No database, no Supabase, no `await`. Every caller passes in the two
 * facts this needs — when the trial started and what the subscription status is —
 * so the rule can be unit-tested against a clock and can never differ between the
 * chat stream, a route gate, and the popup. `trialStore.js` is what reads those
 * facts; this decides what they mean.
 *
 * ── The two conditions, and why both ──────────────────────────────────────────
 *
 * A trial is over when the days have run out AND the account has never
 * subscribed. Dropping either one breaks in a way that costs money or trust:
 *
 *   Days only  → a paying subscriber gets paywalled on day 8. Obviously fatal.
 *   Status only→ never expires, which is not a trial.
 *
 * ⚠️ "NEVER SUBSCRIBED" IS AN ALLOWLIST OF ONE STATUS, NOT "isn't paying now".
 * markSubscriptionCanceled sets plan:"free" alongside status:"canceled", so a
 * lapsed subscriber looks exactly like a new free account on the `plan` column
 * alone. A "not currently active" test therefore hands a SECOND free trial to
 * everyone who ever cancelled.
 *
 * The constant used to live in challengeEligibility.js, which learned the same
 * lesson first; it moved here when the money-back challenge was removed
 * (2026-09-01) and this became its only consumer.
 *
 * ── Where the start date comes from ───────────────────────────────────────────
 *
 * The `trial_grants` table, keyed on normalized email, with `auth.users.created_at`
 * as the fallback for accounts that predate it.
 *
 * ⚠️ THE EMAIL ROW IS AUTHORITATIVE AND THAT IS THE WHOLE POINT. The obvious
 * implementation reads created_at and nothing else — which means deleting your
 * account and signing up again is a fresh 7 days, forever, for free. Because
 * trial_grants has NO foreign key to auth.users, the row outlives the account, so
 * a returning person resumes the REMAINDER of their original window. The clock
 * belongs to the person, not the account.
 *
 * ⚠️ A DIFFERENT EMAIL STILL GETS A FRESH TRIAL, AND NOTHING HERE PRETENDS
 * OTHERWISE. Only a card at signup closes that, and the owner deliberately chose
 * no-card for now. TRIAL_GRANT is what bounds the damage: one abused trial costs
 * us at most its credit ceiling. Do not add fraud heuristics here — the cap is
 * the control, and a heuristic that guesses wrong locks out a real customer.
 */

/** What user_credits.subscription_status reads when an account has never had a
 *  subscription. The one value that means "still eligible for a trial". */
export const NEVER_SUBSCRIBED = "inactive";

const DAY_MS = 86400000;

/** How long a new account gets, before any comped days. */
export const TRIAL_DAYS = 7;

/**
 * How long THIS person's trial runs: the standard window plus whatever an admin
 * comped them (`trial_grants.trial_extra_days`).
 *
 * ⚠️ THE FLOOR LIVES HERE, NOT IN A CHECK CONSTRAINT. The column is deliberately
 * free to go negative so a mistaken "+10 days" can be undone with "-10", which
 * means a fat-fingered "-99" is reachable. Clamping the TOTAL at 0 turns that
 * into "trial is over" — the honest reading — instead of a negative-length
 * window that would make trialEndsAt earlier than trialStartedAt and hand
 * trialDaysLeft a number it was never meant to floor.
 *
 * Garbage in (null, undefined, "abc") reads as the standard trial rather than
 * throwing: this sits under a gate that must never fail closed on bad data.
 */
export function totalTrialDays(extraDays = 0) {
  const extra = Number(extraDays);
  if (!Number.isFinite(extra)) return TRIAL_DAYS;
  return Math.max(0, TRIAL_DAYS + Math.trunc(extra));
}

/**
 * Re-exported, never redeclared. TRIAL_GRANT is defined in creditConfig beside
 * PLANS because that is where every price lives; it is surfaced here so a caller
 * reasoning about the trial gets the clock and the ceiling from one import. Two
 * declarations of this number is exactly the drift this codebase keeps paying for.
 */
export { TRIAL_GRANT } from "./creditConfig";

/**
 * When this person's trial ends, as an ISO string. Null when we cannot tell.
 *
 * ⚠️ NULL MEANS "NO TRIAL ON RECORD", AND EVERY CALLER MUST TREAT IT AS NOT
 * EXPIRED. A missing start date is our bookkeeping failing, not the user running
 * out of time, and the cost of the two mistakes is wildly asymmetric: fail open
 * and we give away a few credits, fail closed and we paywall a paying customer
 * because a row was slow to write.
 */
export function trialEndsAt(startedAt, extraDays = 0) {
  if (!startedAt) return null;
  const started = new Date(startedAt).getTime();
  if (!Number.isFinite(started)) return null;
  return new Date(started + totalTrialDays(extraDays) * DAY_MS).toISOString();
}

/**
 * Whole days remaining, floored at 0. For copy like "3 days left".
 *
 * Rounded UP (ceil), so the last partial day reads "1 day left" rather than
 * "0 days left" to someone who still has hours. A countdown that says zero while
 * the product still works reads as broken.
 */
export function trialDaysLeft(startedAt, now = Date.now(), extraDays = 0) {
  const endsAt = trialEndsAt(startedAt, extraDays);
  if (!endsAt) return null;
  return Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / DAY_MS));
}

/**
 * Has this account subscribed at any point? Subscribers and ex-subscribers are
 * both outside the trial system entirely.
 *
 * Defaults match what the columns mean when UNSET, because a brand-new
 * user_credits row has nulls and that is the never-subscribed case.
 */
export function neverSubscribed({ plan, subscriptionStatus } = {}) {
  return (plan || "free") === "free"
    && (subscriptionStatus || NEVER_SUBSCRIBED) === NEVER_SUBSCRIBED;
}

/**
 * True only when this account's trial is genuinely over and they have never paid.
 *
 * @param {object} account
 * @param {string} account.startedAt — from trialStore (trial_grants row, else auth created_at)
 * @param {string} account.plan
 * @param {string} account.subscriptionStatus
 * @param {number} account.extraDays — comped days, from trial_grants.trial_extra_days
 * @param {number} now
 */
export function isTrialExpired(
  { startedAt, plan, subscriptionStatus, extraDays } = {},
  now = Date.now(),
) {
  if (!neverSubscribed({ plan, subscriptionStatus })) return false;
  const endsAt = trialEndsAt(startedAt, extraDays);
  if (!endsAt) return false; // unknown start — fail OPEN, see trialEndsAt
  return now >= new Date(endsAt).getTime();
}

/**
 * The shape every trial-aware surface reads: the gate decision plus the numbers
 * the popup and the billing panel print. One function so a route, the chat
 * stream, and the UI can never disagree about how many days are left.
 */
export function trialState(account = {}, now = Date.now()) {
  const { startedAt, plan, subscriptionStatus, extraDays } = account;
  const subscriber = !neverSubscribed({ plan, subscriptionStatus });
  return {
    onTrial: !subscriber && !!trialEndsAt(startedAt, extraDays),
    expired: isTrialExpired(account, now),
    endsAt: subscriber ? null : trialEndsAt(startedAt, extraDays),
    daysLeft: subscriber ? null : trialDaysLeft(startedAt, now, extraDays),
    // ⚠️ THE EFFECTIVE LENGTH, NOT THE CONSTANT. A comped account is on a
    // 12-day trial and every countdown that prints this should say so; returning
    // the bare TRIAL_DAYS here would make the pill contradict its own days-left.
    trialDays: totalTrialDays(extraDays),
    // Split out so an admin surface can show "7 days + 5 comped" without
    // re-deriving it. Always a number, so `extraDays > 0` is a safe test.
    extraDays: totalTrialDays(extraDays) - TRIAL_DAYS,
  };
}
