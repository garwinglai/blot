/**
 * Find the last time Blot read this exact page for this owner, so an unchanged page doesn't get
 * re-read on every build. Read side of the reuse rule — [[canReuseDestinationCheck]] decides
 * whether what comes back is still usable.
 *
 * Deliberately a plain scan of the owner's recent plans rather than a new table or a JSONB index:
 * the record already lives on `campaign_plans.plan_data.destination_check`, and someone building
 * campaigns has tens of plans, not thousands. No schema change buys the same answer.
 */

import { destinationKey } from "@/services/analysis/onDemand/landingPage";

// How far back to look. A page checked beyond the reuse ceiling is unusable anyway, so the only
// job of this limit is to keep the scan small for an owner with a long history.
const PLAN_SCAN_LIMIT = 40;

/**
 * @param {Object} supabase   server client (RLS-scoped)
 * @param {string} userId
 * @param {string} url        the destination this build is about to use
 * @returns {Promise<Object|null>} the most recent destination_check for that page, or null
 */
export async function findPriorDestinationCheck(supabase, userId, url) {
  if (!supabase || !userId || !url) return null;
  const key = destinationKey(url);

  try {
    const { data, error } = await supabase
      .from("campaign_plans")
      .select("plan_data, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(PLAN_SCAN_LIMIT);
    if (error) throw error;

    let found = null;
    for (const row of data || []) {
      const check = row?.plan_data?.destination_check;
      if (check?.url && destinationKey(check.url) === key) { found = check; break; }
    }
    if (!found) return null;

    // The one change a content hash can't see. If the owner told Blot they fixed something on
    // this page since that read, the read is void — even if the words came back identical,
    // because "move the price above the fold" is exactly the kind of fix that leaves the text
    // byte-for-byte the same. Their word beats our fingerprint.
    if (await pageFixResolvedSince(supabase, userId, key, found.checked_at)) {
      console.info("[planDestination] prior check voided: the owner reported fixing this page since");
      return null;
    }
    return found;
  } catch (err) {
    // Never let a lookup failure cost the owner their check. Missing the cache costs a scrape;
    // throwing here would take down the read itself.
    console.warn("[planDestination] prior-check lookup failed:", err.message);
    return null;
  }
}

/**
 * Did the owner mark a fix to THIS page done after `since`?
 *
 * Landing-page advisories carry the page they're about in `signal_data.page_url`, so this stays
 * precise: finishing an unrelated task (confirming a close rate, checking a pixel) does not throw
 * away a page read that is still good.
 *
 * `answered` counts alongside `completed` — the owner saying "yes, I changed the headline" in
 * answer to a check is the same news as ticking the task.
 */
async function pageFixResolvedSince(supabase, userId, key, since) {
  if (!since) return false;
  const { data, error } = await supabase
    .from("analysis_ledger")
    .select("signal_data")
    .eq("user_id", userId)
    .in("status", ["completed", "answered"])
    .gt("resolved_at", since)
    .not("signal_data->>page_url", "is", null)
    .limit(25);
  if (error) throw error;
  return (data || []).some((r) => destinationKey(r?.signal_data?.page_url || "") === key);
}
