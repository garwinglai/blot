/**
 * applicationStore — the ONE place `giveaway_applications` is read from and written to.
 *
 * The table has RLS on with zero policies, so it is unreachable except with the
 * secret key. That makes this module the entire access-control surface for the
 * giveaway: names, phone numbers and revenue brackets for every business that
 * applied. Same model as lib/onboarding/leadStore.js and lib/tools/freeToolStore.js.
 *
 * ⚠️ THERE IS NO READ FUNCTION HERE, AND THAT IS DELIBERATE. Nothing in the
 * product needs to list applications: the review happens in the Supabase
 * dashboard by a human, and the notification email carries everything needed to
 * act on one. A `listApplications` here would be one route away from being a
 * public read of the whole list, and the only thing standing between those two
 * states is somebody remembering to check auth on a route they add in a hurry.
 * If an admin screen is ever wanted, it belongs behind `requireAdmin()` and the
 * reader function belongs in the same commit as that check, not before it.
 */

import { createAdminClient } from "@/services/database/admin";
import { hostOf } from "@/lib/utils/webUrl";

function db() {
  return createAdminClient();
}

/**
 * Postgres unique-violation. The duplicate check lives in the database (a unique
 * index on email_normalized) rather than in a read-then-write here, because a
 * read-then-write loses to a double-clicked submit button every time.
 */
const UNIQUE_VIOLATION = "23505";

/**
 * Write one application.
 *
 * @param {Object} app
 * @param {string} app.firstName
 * @param {string} app.lastName
 * @param {string} app.email       as typed, for replying to
 * @param {string} app.phone       as typed, deliberately not normalized
 * @param {string} app.websiteUrl  already normalized and validated by the caller
 * @param {string} app.currentArr  a key from ARR_VALUES
 * @param {string|null} [app.ipHash]
 * @param {Object} [app.source]    utm_* / fbclid touch, for attribution
 * @returns {Promise<{ ok: true, application: Object } | { ok: false, reason: 'duplicate'|'error', message?: string }>}
 *
 * ⚠️ THE THREE CONSENT FLAGS ARE HARD-CODED TRUE HERE RATHER THAN PASSED IN, and
 * that is not laziness. The database CHECKs all three, so a false would be
 * rejected at the constraint anyway. The route's job is to refuse an application
 * that did not tick all three BEFORE it reaches this function, which means by the
 * time we are here the answer is known. Threading them through as parameters
 * would suggest there is a path where one of them is false, and there is not.
 */
export async function createApplication({
  firstName,
  lastName,
  email,
  phone,
  websiteUrl,
  currentArr,
  ipHash = null,
  source = {},
}) {
  const { data, error } = await db()
    .from("giveaway_applications")
    .insert({
      first_name: firstName,
      last_name: lastName,
      email,
      // ⚠️ The ONLY column the duplicate check looks at. `email` stays as typed
      // so a reply reaches them with the capitalisation they chose.
      email_normalized: email.toLowerCase().trim(),
      phone,
      website_url: websiteUrl,
      website_host: hostOf(websiteUrl),
      current_arr: currentArr,
      is_us_based: true,
      is_product_business: true,
      consents_case_study: true,
      ip_hash: ipHash,
      source,
    })
    .select("id, created_at")
    .single();

  if (error) {
    if (error.code === UNIQUE_VIOLATION) return { ok: false, reason: "duplicate" };
    console.error("[applicationStore] insert failed:", error.message);
    return { ok: false, reason: "error", message: error.message };
  }

  return { ok: true, application: data };
}

/**
 * How many applications this IP has sent in the last `windowMs`.
 *
 * ⚠️ A CEILING ON DAMAGE, NOT A DEFENCE. A botnet has as many addresses as it
 * likes, and BotID is what actually stands in front of this form. This exists so
 * one bored person with one browser cannot put a thousand rows in the table.
 *
 * Returns 0 on any failure. A counter that cannot be read must not be a reason to
 * refuse a real application: the failure mode we care about is losing a genuine
 * applicant, not admitting one extra row.
 */
export async function countRecentApplications(ipHash, windowMs) {
  if (!ipHash) return 0;
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await db()
    .from("giveaway_applications")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .gte("created_at", since);

  if (error) {
    console.warn("[applicationStore] rate-limit count failed:", error.message);
    return 0;
  }
  return count || 0;
}
