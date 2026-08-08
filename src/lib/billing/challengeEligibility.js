/**
 * Who the money-back challenge is offered to.
 *
 * One rule, shared by every surface that shows the offer: the floating widget in
 * the app, the button on the billing page, and anything added later. Written
 * here rather than in a component so the answer can't drift between them.
 *
 * Deliberately an ALLOWLIST of a single state, not "isn't currently paying". A
 * lapsed subscriber reads as plan "free" too — markSubscriptionCanceled sets
 * plan:"free" alongside subscription_status:"canceled" — so a "not active" test
 * would re-offer a first-term refund to someone who already had their first
 * term. The offer is for winning new customers, and it is claimable once.
 */

/** What a user_credits row says when the account has never had a subscription. */
export const NEVER_SUBSCRIBED = "inactive";

/**
 * @param {object} account — { plan, subscriptionStatus } as stored on user_credits
 * @returns {boolean} true only for accounts that have never subscribed
 */
export function isChallengeEligible({ plan, subscriptionStatus } = {}) {
  // Null on both columns is a brand new row, which is the eligible case — so the
  // defaults here have to match what the columns mean when unset.
  return (plan || "free") === "free" && (subscriptionStatus || NEVER_SUBSCRIBED) === NEVER_SUBSCRIBED;
}
