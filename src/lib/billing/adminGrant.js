/**
 * Manual credit adjustments from the admin dashboard — comping a prospect enough
 * credits to actually try Blot, and taking them back when a comp was wrong.
 *
 * Both directions act on the ROLLOVER bucket (`user_credits.balance`, what the
 * app calls "purchased credits") for the same reason the signup gift does: it
 * never expires and it survives subscribing, upgrading, and canceling. A grant
 * into the subscription pool would silently vanish at the next renewal, which is
 * the opposite of what a comp is for — and a REMOVAL from it would be undone by
 * the next renewal anyway, since `reset_monthly_credits` SETS that pool rather
 * than adding to it. Purchased is the only pool where either direction sticks.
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
 * null when the amount is good. Negatives are a first-class case, not just a
 * correction: they are how the dashboard removes purchased credits.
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
 * Apply the adjustment — positive to comp, negative to take back. Assumes the
 * caller has already confirmed the actor is an admin. `grantedBy` is the admin's
 * email and `note` is why — both land in the ledger metadata so a balance that
 * doesn't match Stripe can always be traced back to a person and a reason.
 *
 * ⚠️ A REMOVAL IS CLAMPED TO WHAT THEY ACTUALLY HAVE, here rather than in SQL.
 * `grant_credits` already floors the balance with `GREATEST(balance + p_amount, 0)`,
 * so nobody can be driven negative — but it then writes the FULL requested amount
 * as the ledger `delta`. Removing 10,000 from a 3,000 balance would move 3,000 and
 * record -10,000, so the ledger would claim a withdrawal that never happened and
 * anything summing `delta` would be wrong by the difference. Clamping before the
 * call keeps the row equal to the money. (Fixing it in the RPC would be the other
 * option and is the wrong one here: that is a schema change, and the app layer is
 * where we already know the balance we are about to show the admin.)
 *
 * Returns `{ ok, balance, applied, requested }` — `balance` is the user's new
 * TOTAL across both pools (what grant_credits returns) and `applied` is what
 * actually moved, which the caller should report rather than echoing the request.
 */
export async function grantAdminCredits({ userId, credits, note = "", grantedBy = null }) {
  if (!userId) return { ok: false, error: "Pick a user." };

  const invalid = validateGrantAmount(credits);
  if (invalid) return { ok: false, error: invalid };

  const admin = createAdminClient();

  let applied = credits;
  if (credits < 0) {
    const { data: row, error: readError } = await admin
      .from("user_credits")
      .select("balance")
      .eq("user_id", userId)
      .maybeSingle();

    if (readError) {
      console.error("[adminGrant] balance read failed:", readError.message);
      return { ok: false, error: readError.message };
    }

    const purchased = row?.balance || 0;
    applied = -Math.min(Math.abs(credits), purchased);
    // Nothing to take. Say so instead of writing a no-op -0 row that reads like
    // a removal happened.
    if (applied === 0) {
      return { ok: false, error: "They have no purchased credits to remove." };
    }
  }

  const { data, error } = await admin.rpc("grant_credits", {
    p_user_id: userId,
    p_amount: applied,
    p_reason: ADMIN_GRANT_REASON,
    p_bucket: "rollover",
    p_metadata: {
      note: note?.trim() || null,
      granted_by: grantedBy,
      // Only when the two differ, so an ordinary adjustment stays a clean row and
      // a clamped one carries the evidence of what was asked for.
      ...(applied !== credits && { requested: credits, clamped: true }),
    },
  });

  if (error) {
    console.error("[adminGrant] grant_credits RPC failed:", error.message);
    return { ok: false, error: error.message };
  }

  return { ok: true, balance: data ?? 0, applied, requested: credits };
}
