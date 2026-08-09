/**
 * Manual credit grants from the admin dashboard — comping a prospect enough
 * credits to actually try Blot.
 *
 * Lands in the ROLLOVER bucket (`user_credits.balance`, what the app calls
 * "purchased credits") for the same reason the signup gift does: it never
 * expires and it survives subscribing, upgrading, and canceling. A grant into
 * the subscription pool would silently vanish at the next renewal, which is the
 * opposite of what a comp is for.
 */

import { createAdminClient } from "@/services/database/admin";

/** Reason written to credit_ledger. Also the key the user's billing history labels. */
export const ADMIN_GRANT_REASON = "grant_admin";

/**
 * Ceiling on a single adjustment. Not a policy limit — a typo guard. Nothing we
 * comp is anywhere near this, so a stray zero gets rejected instead of minting
 * a million credits that then have to be clawed back by hand.
 */
export const MAX_GRANT = 500_000;

/**
 * Validate an amount before it reaches the RPC. Returns an error string, or
 * null when the amount is good. Negatives are allowed so a mistyped grant can
 * be corrected from the same screen — `grant_credits` floors the balance at 0,
 * so an over-large correction can't drive anyone negative.
 */
export function validateGrantAmount(credits) {
  if (typeof credits !== "number" || !Number.isFinite(credits)) return "Enter a number of credits.";
  if (!Number.isInteger(credits)) return "Credits must be a whole number.";
  if (credits === 0) return "Enter an amount other than zero.";
  if (Math.abs(credits) > MAX_GRANT) {
    return `That's over the ${MAX_GRANT.toLocaleString()} credit limit for one adjustment.`;
  }
  return null;
}

/**
 * Apply the grant. Assumes the caller has already confirmed the actor is an
 * admin. `grantedBy` is the admin's email and `note` is why — both land in the
 * ledger metadata so a balance that doesn't match Stripe can always be traced
 * back to a person and a reason.
 *
 * Returns `{ ok, balance }` where `balance` is the user's new TOTAL across both
 * pools (that's what grant_credits returns), or `{ ok: false, error }`.
 */
export async function grantAdminCredits({ userId, credits, note = "", grantedBy = null }) {
  if (!userId) return { ok: false, error: "Pick a user." };

  const invalid = validateGrantAmount(credits);
  if (invalid) return { ok: false, error: invalid };

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("grant_credits", {
    p_user_id: userId,
    p_amount: credits,
    p_reason: ADMIN_GRANT_REASON,
    p_bucket: "rollover",
    p_metadata: { note: note?.trim() || null, granted_by: grantedBy },
  });

  if (error) {
    console.error("[adminGrant] grant_credits RPC failed:", error.message);
    return { ok: false, error: error.message };
  }

  return { ok: true, balance: data ?? 0 };
}
