/**
 * Undo an account that "Log in with Google" just created by accident.
 *
 * ⚠️ THIS EXISTS BECAUSE GOOGLE OAUTH HAS NO LOG-IN-ONLY MODE. Supabase's
 * `signInWithOAuth` is really sign-in-or-sign-up: a stranger who taps the Google
 * button in the log-in modal gets a real account, lands in the product with no
 * onboarding and no signup credits, and is never told anything happened. Email
 * log-in has always answered "no account with this email" — this is what makes
 * the Google button answer the same way.
 *
 * ⚠️ IT DELETES, RATHER THAN JUST SIGNING THEM OUT, AND THAT IS THE POINT.
 * Leaving the row behind would make `accountExists` start saying yes for that
 * address, so /start would send them to log in and log in would tell them there
 * is no account — a loop with no exit. Deleting keeps one answer true everywhere.
 *
 * ⚠️ THE THREE GATES BELOW ARE LOAD-BEARING. Between them the only row this can
 * ever touch is one created seconds ago by the very request doing the deleting:
 *
 *   1. the caller asked for log-in mode (`?mode=login` on the callback URL)
 *   2. no `user_credits` row — every account that ever completed signup has one
 *   3. `created_at` is within FRESH_WINDOW_MS
 *
 * Gate 2 alone would be enough to catch a genuine new user, but not enough to be
 * safe: an old account whose grant failed also has no credits row, and gate 3 is
 * what keeps this from deleting them.
 *
 * ⚠️ A FAILED DELETE IS SURVIVABLE, A FAILED SIGN-OUT IS NOT. If the delete
 * throws we still refuse the login, and the stray row costs the user nothing:
 * signing up later finds no credits row, so they are still granted and still
 * attributed. Letting them through with a session is the outcome worth avoiding.
 */

import { createAdminClient } from "@/services/database/admin";

// Generous next to this route's 120s ceiling, tight next to an account's life.
const FRESH_WINDOW_MS = 5 * 60 * 1000;

/**
 * Was this user created by the OAuth exchange that just ran?
 * @param {{ id: string, created_at?: string }} user
 * @returns {Promise<boolean>}
 */
async function wasJustCreated(user) {
  const createdAt = Date.parse(user?.created_at ?? "");
  if (!Number.isFinite(createdAt)) return false;
  if (Date.now() - createdAt > FRESH_WINDOW_MS) return false;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("user_credits")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  // Unknown is not "new". A lookup that errored must never authorise a delete.
  if (error) return false;
  return !data;
}

/**
 * @param {{ supabase: object, user: object }} args
 * @returns {Promise<boolean>} true when the account was refused and rolled back
 */
export async function rejectNewOAuthLogin({ supabase, user }) {
  if (!user?.id) return false;
  if (!(await wasJustCreated(user))) return false;

  // Order matters: revoke the session this request just minted before the row it
  // points at disappears, so no half-live session outlives the account.
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.error("[rejectNewOAuthLogin] sign out failed:", err?.message);
  }

  try {
    await createAdminClient().auth.admin.deleteUser(user.id);
  } catch (err) {
    console.error("[rejectNewOAuthLogin] delete failed:", err?.message);
  }

  return true;
}
