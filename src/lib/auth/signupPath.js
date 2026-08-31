/**
 * Where "Sign up" goes. One definition, for every CTA on the site.
 *
 * ⚠️ THIS IS THE ROLLBACK LEVER FOR THE WHOLE ONBOARDING-FIRST PROJECT. Sign-up
 * moved from a bare form to `/start`, where Blot reads the visitor's brand and
 * landing page BEFORE asking them to create anything, and the account is the
 * last step rather than the first. Putting `/signup` back here reverts the live
 * path in one edit. See docs/ONBOARDING-FIRST-PLAN.md.
 *
 * ⚠️ IT IS A MODULE, NOT A LINE INSIDE useAuthGate, BECAUSE FOUR SURFACES CANNOT
 * USE THE HOOK. useAuthGate claimed to be the only file that knew the split, and
 * it had stopped being true: /blog and the three free-tool pages have no `next`
 * or `error` bounce to read, so each kept its own copy of the destination, and
 * the log-in modal still pointed at the pre-flip `/signup`. A "single switch"
 * with five copies is the thing that fails silently — you flip it, most of the
 * site moves, and the stragglers keep quietly delivering the old flow.
 *
 * ⚠️ `/signup` ITSELF IS NOT AN ENTRY POINT ANY MORE, IT IS THE LAST STEP. The
 * LeadFlow at /start links to it directly on purpose (that is the terminus, and
 * its degraded fallback when the lead store is down); routing that through here
 * would be a loop. Nothing else should link to /signup.
 */

const SIGNUP_ENTRY = "/start";

/**
 * @param {string} [next] a validated destination to carry through signup
 * @returns {string}
 */
export function signupPath(next) {
  return next ? `${SIGNUP_ENTRY}?next=${encodeURIComponent(next)}` : SIGNUP_ENTRY;
}
