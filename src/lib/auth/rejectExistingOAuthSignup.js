/**
 * Refuse a "Continue with Google" that turned out to be an account we already have.
 *
 * ⚠️ THE MIRROR OF rejectNewOAuthLogin, AND THE ASYMMETRY IS THE WHOLE POINT.
 * Google's OAuth is sign-in-or-sign-up in both directions: that file rolls back
 * an account the LOG-IN button created by accident, this one refuses a LOG-IN
 * the SIGN-UP button performed by accident. Same missing switch, opposite harm.
 *
 * ⚠️ IT NEVER DELETES. Not a line of it. The row on the other side of this check
 * is a real customer with a real brand kit, and the only thing being undone is
 * the session this request just minted. rejectNewOAuthLogin can delete because
 * the account it touches is seconds old and unwanted; copying that behaviour
 * here would be the worst bug in the codebase.
 *
 * ⚠️ WHY IT MATTERS BEYOND THE WRONG SESSION. The lead cookie is still in the
 * browser at this point, so an established account allowed through gets
 * claimLeadForUser run against it — which copies a brand new /start analysis
 * over that account's existing brand kit, industry and survey answers. Silently.
 *
 * ⚠️ BOTH GATES MUST AGREE, AND "WE DO NOT KNOW" MEANS LET THEM THROUGH. The two
 * mistakes are not symmetrical: refusing a genuinely new signup tells a stranger
 * they already have an account they cannot log into, which ends the funnel;
 * letting an existing one through is only the behaviour we had yesterday. So an
 * unreadable timestamp, a failed lookup and a missing credits row all read as
 * "new", and the claim guard behind this is what catches whatever gets past.
 */

import { createAdminClient } from "@/services/database/admin";

// Same window rejectNewOAuthLogin uses, for the same reason: generous against
// this route's 120s ceiling, tight against the life of an account.
const FRESH_WINDOW_MS = 5 * 60 * 1000;

/**
 * Did this account exist before the request that is running right now?
 *
 * `user_credits` is the marker because every account that has ever completed
 * signup has a row — grantSignupCredits writes it in the callback, BELOW this
 * check, so a genuinely new account cannot have one yet no matter how it got
 * here. Age alone would not do: an account whose credit grant failed is old and
 * has no row, and an account created two minutes ago in another tab is new and
 * has one.
 *
 * @param {{ id: string, created_at?: string }} user
 * @returns {Promise<boolean>}
 */
async function isEstablished(user) {
  const createdAt = Date.parse(user?.created_at ?? "");
  if (!Number.isFinite(createdAt)) return false;
  if (Date.now() - createdAt <= FRESH_WINDOW_MS) return false;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("user_credits")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  // A lookup that errored must never authorise a refusal.
  if (error) return false;
  return Boolean(data);
}

/**
 * @param {{ supabase: object, user: object }} args
 * @returns {Promise<boolean>} true when the signup was refused and the session dropped
 */
export async function rejectExistingOAuthSignup({ supabase, user }) {
  if (!user?.id) return false;
  if (!(await isEstablished(user))) return false;

  /**
   * ⚠️ `scope: "local"` IS LOAD-BEARING. supabase-js defaults signOut to
   * GLOBAL, which revokes every refresh token the account holds — so a mis-click
   * on this page would sign the person out of Blot on their phone, their laptop
   * and every other tab. Local revokes only the session this request just
   * minted, which is the one thing that should not have existed.
   *
   * The caller also deletes the `sb-` cookies on the response it returns, and
   * that is what actually guarantees the browser is left holding nothing. This
   * is here so the refresh token is revoked rather than merely abandoned.
   */
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch (err) {
    console.error("[rejectExistingOAuthSignup] sign out failed:", err?.message);
  }

  return true;
}
