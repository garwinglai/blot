/**
 * When the owner last marked a fix to each page done, keyed by page.
 *
 * A stored page read is reused for up to a week (AUDIT_REUSE_WINDOW_MS). An owner who fixes the
 * page on day one would otherwise get advice about the old page for six more days. Their own
 * "done" on a page task is the change signal: a read made before it is about a page that is gone.
 *
 * ⚠️ NOT A FINGERPRINT OF THE PAGE. Hashing the page text was built and reverted on 2026-08-29:
 * cookie banners and popups make every load differ, so it reported "changed" on every read.
 *
 * Only `completed` counts. `cleared` is the analyzer closing the card from a read it already made,
 * so it never predates a read.
 */

import { pageKey, AUDIT_REUSE_WINDOW_MS } from "./pageAuditStore";

/** @returns {Promise<Map<string, string>>} pageKey -> ISO time of the latest fix marked done */
export async function loadPageFixTimes(supabase, userId) {
  const out = new Map();
  if (!supabase || !userId) return out;
  const since = new Date(Date.now() - AUDIT_REUSE_WINDOW_MS).toISOString();
  const { data, error } = await supabase
    .from("analysis_ledger")
    .select("signal_data, resolved_at")
    .eq("user_id", userId)
    .eq("status", "completed")
    .gte("resolved_at", since)
    .order("resolved_at", { ascending: false })
    .limit(50);
  if (error) {
    // Unknown is not "unchanged": fall back to the usual reuse, never fail the analysis.
    console.warn("[pageFixTimes] lookup failed:", error.message);
    return out;
  }
  for (const row of data || []) {
    const url = row.signal_data?.page_url;
    const key = url ? pageKey(url) : null;
    if (key && !out.has(key)) out.set(key, row.resolved_at);
  }
  return out;
}
