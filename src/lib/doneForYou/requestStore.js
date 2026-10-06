/**
 * The ONE place `done_for_you_requests` is written. RLS is on with no policies,
 * so this module plus its route is the table's whole access surface.
 *
 * ⚠️ No list or read-all function, on purpose (same as giveaway/applicationStore):
 * requests are read by a human in the Supabase dashboard and the email carries
 * everything needed to reply.
 */

import { createAdminClient } from "@/services/database/admin";

const DAY_MS = 24 * 60 * 60 * 1000;

/** @returns {Promise<{ ok: true } | { ok: false, message: string }>} */
export async function createRequest({ userId = null, origin, ipHash = null, ...r }) {
  const { error } = await createAdminClient()
    .from("done_for_you_requests")
    .insert({
      user_id: userId,
      name: r.name,
      email: r.email,
      email_normalized: r.email.toLowerCase().trim(),
      business_name: r.businessName,
      website_url: r.websiteUrl,
      acquisition_source: r.acquisitionSource,
      acquisition_source_other: r.acquisitionSourceOther || null,
      ads_managed_by: r.adsManagedBy,
      monthly_ad_budget: r.monthlyAdBudget,
      origin,
      ip_hash: ipHash,
    });
  if (error) {
    console.error("[doneForYou] insert failed:", error.message);
    return { ok: false, message: error.message };
  }
  return { ok: true };
}

/**
 * Whether this address already asked in the last day. A double-click or a
 * second try after closing the tab gets the same thank-you, with no second row
 * and no second email. False on any read failure: a counter we cannot read must
 * never cost us a real request.
 */
export async function askedRecently(email) {
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const { count, error } = await createAdminClient()
    .from("done_for_you_requests")
    .select("id", { count: "exact", head: true })
    .eq("email_normalized", email.toLowerCase().trim())
    .gte("created_at", since);
  if (error) return false;
  return (count || 0) > 0;
}

/** Requests from this IP in the last `windowMs`. 0 on failure, for the same reason. */
export async function countRecentFromIp(ipHash, windowMs) {
  if (!ipHash) return 0;
  const since = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await createAdminClient()
    .from("done_for_you_requests")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash)
    .gte("created_at", since);
  if (error) return 0;
  return count || 0;
}
