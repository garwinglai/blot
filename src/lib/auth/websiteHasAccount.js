/**
 * Does an account already exist for this WEBSITE?
 *
 * The sibling of accountExists, and deliberately weaker. An email address is
 * proof of identity — typing it means you hold the inbox, so a match there is a
 * different door and the flow forks. A domain is proof of nothing: anyone can
 * type anyone's. So this reports a fact and the caller offers a choice; it must
 * never be the thing that stops someone.
 *
 * ⚠️ IT NEVER RETURNS WHO OWNS THE ACCOUNT. Not the email, not the name, not the
 * provider. The visitor has not proved any connection to this domain, and
 * handing back "acme.com belongs to jane@acme.com" turns a signup form into an
 * address-harvesting endpoint for any business already using Blot. The boolean
 * is all the UI needs: a real owner knows their own address, and a stranger
 * learns nothing they can use.
 *
 * ⚠️ ONE BUSINESS CAN HONESTLY HAVE SEVERAL ACCOUNTS — a founder and a marketer,
 * an agency running it for them, someone re-signing up on a work address. That
 * is why the caller keeps going. See feedback: Blot never hard-blocks.
 *
 * ⚠️ IT NEVER THROWS, same contract as accountExists. A failed lookup reads as
 * "we do not know", and the caller treats that as "carry on" — refusing to let
 * someone start because a lookup errored is far worse than a returning user
 * seeing one extra form.
 */

import { createAdminClient } from "@/services/database/admin";
import { hostOf } from "@/lib/utils/webUrl";

/** Same normalisation on both sides of the comparison. hostOf strips `www.` but does not lowercase its fallback path. */
const key = (url) => (hostOf(url) || "").toLowerCase();

/**
 * Does any of these rows name the same website?
 *
 * ⚠️ EXPORTED SO IT CAN BE TESTED WITHOUT A DATABASE, which is the only way this
 * gets tested at all — the repo runs vitest in `node` with no React testing
 * library, so pure logic is pulled out rather than reached through a caller.
 * This is the half that can be wrong in a way nobody notices: a false match
 * tells a stranger their domain is taken, a miss lets a colleague sit through a
 * read their teammate already paid for.
 */
export function hasHostMatch(rows, websiteUrl) {
  const host = key(websiteUrl);
  if (!host) return false;
  return (rows || []).some((row) => key(row?.source_url) === host);
}

/**
 * @param {string} websiteUrl
 * @returns {Promise<{exists: boolean}>}
 */
export async function websiteHasAccount(websiteUrl) {
  const host = key(websiteUrl);
  if (!host) return { exists: false };

  try {
    /**
     * ⚠️ THE `ilike` IS A NARROWING FILTER, NOT THE TEST. It pulls the handful of
     * rows whose stored URL contains this string; the host equality below is
     * what actually decides. That split matters both ways — `%acme.com%` alone
     * would match `notacme.com` and `acme.com.phishing.net`, and SQL equality
     * alone would miss `https://www.acme.com/` for `acme.com`. Same two-step
     * leadStore uses, for the same reason.
     *
     * ⚠️ BOUNDED, because an unbounded select truncates at 1000 rows with no
     * error. The `%host%` filter keeps this to a few rows in practice; the limit
     * is there so growth can never turn a match into a silent miss.
     */
    const { data, error } = await createAdminClient()
      .from("business_profiles")
      .select("source_url")
      .ilike("source_url", `%${host}%`)
      .limit(50);

    if (error) {
      console.error("[websiteHasAccount] lookup failed:", error.message);
      return { exists: false };
    }

    /**
     * ⚠️ NO JOIN TO auth.users IS NEEDED, AND THAT IS A SCHEMA FACT, NOT AN
     * OVERSIGHT. business_profiles.user_id is `REFERENCES auth.users(id) ON
     * DELETE CASCADE`, so a row here cannot outlive its account. Contrast
     * onboarding_leads, which has NO foreign key on claimed_by at all — deleted
     * accounts leave ghost-claimed rows there forever. If that cascade is ever
     * dropped, this function starts reporting deleted accounts as live.
     */
    return { exists: hasHostMatch(data, websiteUrl) };
  } catch (err) {
    console.error("[websiteHasAccount] lookup failed:", err.message);
    return { exists: false };
  }
}
