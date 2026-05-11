/**
 * Refresh a customer_lists row's match status from Meta.
 *
 * Meta matches hashed customer rows asynchronously — the count returned right
 * after upload is usually 0 or low and climbs over minutes-to-hours as Meta
 * processes the data. We poll their API on demand (no webhook exists for this
 * event) and update the local row.
 *
 * Two callers:
 *   - runStrategist's gather→plan transition (auto, when picked audience is
 *     still in matching state)
 *   - The "Check audience" button on the review card (user-triggered)
 *
 * Returns the refreshed state so the caller can decide what to do next:
 *   { match_count, status, state }
 *
 * state values mirror IntakeCustomerListCard's classifier:
 *   "ready"     — match_count >= 100, audience ready to use
 *   "matching"  — Meta still processing; match_count null or below threshold
 *                 and Meta hasn't reported a final count yet
 *   "too_small" — Meta finished, match_count below 100 (functionally dead)
 *   "missing"   — list not found / no past_customers_audience_id / Meta error
 */

import { getAudienceDetails } from "../customAudiences";

const MIN_MATCH_USABLE = 100;

/**
 * @param {Object} args
 * @param {Object} args.supabase - authed supabase client
 * @param {string} args.userId
 * @param {string} args.listId - customer_lists.id
 * @returns {Promise<{ match_count: number|null, status: string, state: "ready"|"matching"|"too_small"|"missing", refreshed: boolean }>}
 */
export async function refreshAudienceMatchStatus({ supabase, userId, listId }) {
  if (!supabase || !userId || !listId) {
    return { match_count: null, status: "missing", state: "missing", refreshed: false };
  }

  // 1. Read the list row + the user's Meta integration for the access token.
  const [{ data: list }, { data: integration }] = await Promise.all([
    supabase
      .from("customer_lists")
      .select("id, past_customers_audience_id, status, meta_match_count, name")
      .eq("id", listId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("user_integrations")
      .select("access_token")
      .eq("user_id", userId)
      .eq("platform", "meta")
      .eq("is_active", true)
      .maybeSingle(),
  ]);

  if (!list) {
    return { match_count: null, status: "missing", state: "missing", refreshed: false };
  }

  // No Meta audience id means the list never made it to Meta (or pending TOS).
  // Nothing to refresh.
  if (!list.past_customers_audience_id) {
    return {
      match_count: list.meta_match_count ?? null,
      status: list.status,
      state: classifyState(list.status, list.meta_match_count),
      refreshed: false,
    };
  }
  if (!integration?.access_token) {
    return {
      match_count: list.meta_match_count ?? null,
      status: list.status,
      state: classifyState(list.status, list.meta_match_count),
      refreshed: false,
    };
  }

  // 2. Hit Meta for fresh details. Failure here just returns the stored values
  // — don't break the strategist flow if Meta is having a bad minute.
  let freshCount = null;
  try {
    const details = await getAudienceDetails(integration.access_token, list.past_customers_audience_id);
    // Meta returns -1 when the count isn't ready yet; coerce to null so
    // downstream readers don't think the audience legitimately has -1 matches.
    freshCount = details.approximateCount > 0 ? details.approximateCount : null;
  } catch (err) {
    console.warn("[refreshAudienceMatchStatus] Meta fetch failed:", err.message);
    return {
      match_count: list.meta_match_count ?? null,
      status: list.status,
      state: classifyState(list.status, list.meta_match_count),
      refreshed: false,
    };
  }

  // 3. Update the row if the count changed. Don't touch status — the upload
  // pipeline owns that. We only patch meta_match_count + updated_at.
  const changed = freshCount != null && freshCount !== list.meta_match_count;
  if (changed) {
    const { error: writeErr } = await supabase
      .from("customer_lists")
      .update({ meta_match_count: freshCount, updated_at: new Date().toISOString() })
      .eq("id", listId)
      .eq("user_id", userId);
    if (writeErr) {
      console.warn("[refreshAudienceMatchStatus] write failed:", writeErr.message);
    }
  }

  const finalCount = freshCount ?? list.meta_match_count ?? null;
  return {
    match_count: finalCount,
    status: list.status,
    state: classifyState(list.status, finalCount),
    refreshed: changed,
  };
}

function classifyState(status, matchCount) {
  if (status === "pending_meta") return "matching"; // upload hasn't been pushed yet
  if (status === "failed") return "missing";
  if (status === "uploading") return "matching";
  if (matchCount == null) return "matching";
  if (matchCount < MIN_MATCH_USABLE) return "too_small";
  return "ready";
}

// Exported for tests
export const __test__ = { classifyState, MIN_MATCH_USABLE };
