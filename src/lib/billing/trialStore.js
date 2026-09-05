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
 * This person's trial clock: when it started, and how many days an admin comped
 * on top. `{ startedAt, extraDays }`, with startedAt null when we have no record.
 *
 * Order matters: the trial_grants ROW WINS over the account's created_at, and
 * that ranking is the anti-re-trial mechanism. A returning person has a new
 * account (new created_at, looks like day zero) but the same email, so reading
 * the row first is what resumes their original window instead of restarting it.
 *
 * Falls back to `accountCreatedAt` for accounts that predate the table. Callers
 * pass it from the already-loaded auth user, so this stays one indexed lookup.
 *
 * ⚠️ THE TWO FIELDS COME BACK TOGETHER BECAUSE THEY ARE ONE ANSWER. Reading the
 * start date without the comped days computes a trial length that is wrong for
 * exactly the accounts someone went out of their way to help, and an expiry that
 * is wrong in the paywalling direction. One row, one read, both columns.
 */
export async function getTrialRecord({ email, accountCreatedAt } = {}) {
  if (!email) return { startedAt: accountCreatedAt || null, extraDays: 0 };
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("trial_grants")
      .select("trial_started_at, trial_extra_days")
      .eq("email_normalized", normalizeEmail(email))
      .maybeSingle();

    /**
     * ⚠️ A QUERY ERROR MUST NOT DEGRADE INTO accountCreatedAt. PostgREST reports a
     * failed select as an `error` object with `data: null` — it does not throw —
     * so without this branch the line below would read the null as "no row on
     * file" and hand back the account's creation date. That is the ONE fallback
     * that is wrong in the paywalling direction: every account seeded by
     * migrate-trial-grants.sql has a trial_started_at (2026-09-01) far LATER than
     * its auth.users.created_at (Aug 10-26), so silently substituting the older
     * date declares those trials long expired and locks the person out.
     *
     * Returning a null start is the documented fail-open: trialEndsAt reads null
     * as unknown and isTrialExpired treats unknown as NOT expired.
     *
     * This is also what stands between a deploy and an unapplied migration —
     * selecting trial_extra_days before the column exists lands exactly here.
     */
    if (error) {
      console.error("[trial] getTrialRecord query failed:", error.message);
      return { startedAt: null, extraDays: 0 };
    }

    return {
      startedAt: data?.trial_started_at || accountCreatedAt || null,
      extraDays: data?.trial_extra_days || 0,
    };
  } catch (e) {
    // ⚠️ FAIL OPEN, DELIBERATELY. A read failure here must not paywall anybody.
    // Returning the account's own created_at is the conservative answer: it is
    // the honest start date for the common case, and the only thing it loses is
    // the re-trial protection for one request on a database blip. Zero comped
    // days is the same kind of answer — it can only SHORTEN a window we failed
    // to read, and the gate above this fails open on a missing start anyway.
    console.error("[trial] getTrialRecord failed:", e?.message);
    return { startedAt: accountCreatedAt || null, extraDays: 0 };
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

/**
 * Comp this person extra trial days, or take comped days back with a negative
 * `days`. Cumulative: +3 then +3 leaves 6.
 *
 * ⚠️ THIS IS THE ONLY PRODUCT PATH THAT MAY LENGTHEN A TRIAL, AND IT NEVER
 * TOUCHES trial_started_at. Moving the start date is the tempting one-line
 * version and it silently destroys two things: the first-contact date for anyone
 * whose auth.users row is gone (this table outliving the account is its entire
 * purpose), and any way to tell a comped trial from an ordinary one afterwards.
 * scripts/trial-clock.mjs still moves the date because QA needs to simulate a
 * clock; nothing shipped to users may.
 *
 * ⚠️ A MISSING ROW IS BACKFILLED AT `accountCreatedAt`, NOT AT now(). getTrialRecord
 * falls back to the account's creation date when no row exists, so an insert
 * stamped now() would quietly shove that person's start date forward — handing a
 * three-week-old account a brand-new window on top of the days being comped.
 * Passing their real created_at keeps the clock exactly where it already read.
 *
 * Read-modify-write, not an atomic increment: this is a single-admin internal
 * tool, and two simultaneous grants to the SAME email is not a real scenario. If
 * that ever changes this needs an RPC doing `trial_extra_days = trial_extra_days + n`.
 *
 * @returns {Promise<{ok: boolean, extraDays?: number, startedAt?: string, error?: string}>}
 */
export async function extendTrial({ email, days, accountCreatedAt } = {}) {
  if (!email) return { ok: false, error: "No email for that account." };

  const delta = Math.trunc(Number(days));
  if (!Number.isFinite(delta) || delta === 0) {
    return { ok: false, error: "Enter a number of days." };
  }

  const normalized = normalizeEmail(email);
  try {
    const admin = createAdminClient();
    const { data: existing } = await admin
      .from("trial_grants")
      .select("trial_started_at, trial_extra_days")
      .eq("email_normalized", normalized)
      .maybeSingle();

    const nextExtra = (existing?.trial_extra_days || 0) + delta;
    const now = new Date().toISOString();

    if (!existing) {
      const startedAt = accountCreatedAt || now;
      const { error } = await admin.from("trial_grants").insert({
        email_normalized: normalized,
        trial_started_at: startedAt,
        trial_extra_days: nextExtra,
      });
      if (error) return { ok: false, error: error.message };
      return { ok: true, extraDays: nextExtra, startedAt };
    }

    const { error } = await admin
      .from("trial_grants")
      .update({ trial_extra_days: nextExtra, updated_at: now })
      .eq("email_normalized", normalized);
    if (error) return { ok: false, error: error.message };

    return { ok: true, extraDays: nextExtra, startedAt: existing.trial_started_at };
  } catch (e) {
    console.error("[trial] extendTrial failed:", e?.message);
    return { ok: false, error: "That didn't go through." };
  }
}
