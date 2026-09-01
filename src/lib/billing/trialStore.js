/**
 * Reading and writing `trial_grants` — the only module that touches that table.
 *
 * The table has RLS on with ZERO policies and is revoked from anon/authenticated,
 * so the service key is the only door. Same posture as freeToolStore and
 * leadStore, and for the same reason: the row is keyed on an email that may
 * belong to no account at all, so there is no auth.uid() to write a policy
 * against. Keeping every read and write here is what makes that enforceable.
 *
 * `trial.js` decides what the dates MEAN. This only fetches them.
 */

import { createAdminClient } from "@/services/database/admin";
import { normalizeEmail } from "@/lib/tools/freeToolStore";

/**
 * ⚠️ normalizeEmail IS IMPORTED, NEVER REIMPLEMENTED.
 *
 * It folds case, strips +tags, rewrites googlemail.com, and drops dots on the
 * domains where they are not significant. A second, simpler normalizer here
 * would be weaker than that one, and weaker means "you+1@gmail.com" is an
 * unlimited trial generator. The two must be the same function, so it is the
 * same function. It lives in freeToolStore because that is where the
 * plus-address bypass was first closed; if it ever moves to lib/utils, both
 * callers move together.
 */

/**
 * When this person's trial started. Null when we have no record.
 *
 * Order matters: the trial_grants ROW WINS over the account's created_at, and
 * that ranking is the anti-re-trial mechanism. A returning person has a new
 * account (new created_at, looks like day zero) but the same email, so reading
 * the row first is what resumes their original window instead of restarting it.
 *
 * Falls back to `accountCreatedAt` for accounts that predate the table. Callers
 * pass it from the already-loaded auth user, so this stays one indexed lookup.
 */
export async function getTrialStart({ email, accountCreatedAt } = {}) {
  if (!email) return accountCreatedAt || null;
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("trial_grants")
      .select("trial_started_at")
      .eq("email_normalized", normalizeEmail(email))
      .maybeSingle();
    return data?.trial_started_at || accountCreatedAt || null;
  } catch (e) {
    // ⚠️ FAIL OPEN, DELIBERATELY. A read failure here must not paywall anybody.
    // Returning the account's own created_at is the conservative answer: it is
    // the honest start date for the common case, and the only thing it loses is
    // the re-trial protection for one request on a database blip.
    console.error("[trial] getTrialStart failed:", e?.message);
    return accountCreatedAt || null;
  }
}

/**
 * Record that this person's trial has begun. Idempotent and, crucially,
 * NON-DESTRUCTIVE: `ON CONFLICT DO NOTHING` semantics via ignoreDuplicates, so a
 * second signup on the same email leaves the ORIGINAL date in place.
 *
 * ⚠️ NEVER UPSERT THIS ROW. An upsert that overwrites trial_started_at turns the
 * table into an elaborate no-op — delete the account, sign up again, and the
 * write moves the date forward to today, which is precisely the loophole the
 * table exists to close. If you find yourself reaching for `upsert` without
 * `ignoreDuplicates`, stop.
 *
 * Returns the start date now in force (existing or newly written).
 */
export async function startTrial({ userId, email } = {}) {
  if (!email) return null;
  const normalized = normalizeEmail(email);
  try {
    const admin = createAdminClient();
    await admin
      .from("trial_grants")
      .upsert(
        { email_normalized: normalized, first_user_id: userId || null },
        { onConflict: "email_normalized", ignoreDuplicates: true },
      );
    // Read back rather than trusting the insert: on a conflict nothing was
    // written and the row already there is the one that counts.
    const { data } = await admin
      .from("trial_grants")
      .select("trial_started_at")
      .eq("email_normalized", normalized)
      .maybeSingle();
    return data?.trial_started_at || null;
  } catch (e) {
    console.error("[trial] startTrial failed:", e?.message);
    return null;
  }
}
