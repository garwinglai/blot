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
 *   { match_count, status, state, refreshed }
 *
 * State values come from the shared classifier in src/lib/audiences/state.js.
 */

import { getAudienceDetails } from "../customAudiences";
import { refreshMetaTokenIfNeeded } from "@/services/integrations/meta/refreshToken";
import { classifyAudienceStateLoose } from "@/lib/audiences/state";

/**
 * @param {Object} args
 * @param {Object} args.supabase - authed supabase client
 * @param {string} args.userId
 * @param {string} args.listId - customer_lists.id
 * @returns {Promise<{ match_count: number|null, status: string, state: string, refreshed: boolean }>}
 */
export async function refreshAudienceMatchStatus({ supabase, userId, listId }) {
  if (!supabase || !userId || !listId) {
    return { match_count: null, status: "missing", state: "missing", refreshed: false };
  }

  // 1. Read the list row + the user's Meta integration for the access token.
  // Pull token_expires_at + id so refreshMetaTokenIfNeeded can renew if needed.
  // We read the new delivery_status / operation_status / is_floor fields so
  // the response state reflects Meta's authoritative signals when present
  // and falls back to match_count for legacy rows.
  const [{ data: list }, { data: integration }] = await Promise.all([
    supabase
      .from("customer_lists")
      .select(
        "id, past_customers_audience_id, status, meta_match_count, "
        + "meta_delivery_status, meta_operation_status, meta_match_count_is_floor, "
        + "name, row_count"
      )
      .eq("id", listId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("user_integrations")
      .select("id, user_id, access_token, token_expires_at")
      .eq("user_id", userId)
      .eq("platform", "meta")
      .eq("is_active", true)
      .maybeSingle(),
  ]);

  if (!list) {
    return { match_count: null, status: "missing", state: "missing", refreshed: false };
  }

  // Build the loose-classifier args once — every early-return path needs the
  // same shape, derived from whatever's currently in the row.
  const looseArgs = {
    status: list.status,
    matchCount: list.meta_match_count,
    deliveryStatus: list.meta_delivery_status,
    operationStatus: list.meta_operation_status,
    isFloor: list.meta_match_count_is_floor === true,
  };

  // No Meta audience id means the list never made it to Meta (or pending TOS).
  // Nothing to refresh.
  if (!list.past_customers_audience_id) {
    return {
      match_count: list.meta_match_count ?? null,
      status: list.status,
      state: classifyAudienceStateLoose(looseArgs),
      refreshed: false,
    };
  }
  if (!integration?.access_token) {
    return {
      match_count: list.meta_match_count ?? null,
      status: list.status,
      state: classifyAudienceStateLoose(looseArgs),
      refreshed: false,
    };
  }

  // Refresh token if expiring within 7 days. Mirrors the cron's behavior so
  // user-triggered "Check audience" doesn't silently fail with a stale token
  // while the cron succeeds.
  let token = integration.access_token;
  try {
    const { refreshStatus, integration: updated } = await refreshMetaTokenIfNeeded(supabase, integration);
    if (refreshStatus === "expired" || refreshStatus === "failed") {
      return {
        match_count: list.meta_match_count ?? null,
        status: list.status,
        state: classifyAudienceStateLoose(looseArgs),
        refreshed: false,
      };
    }
    token = updated.access_token || token;
  } catch (err) {
    console.warn("[refreshAudienceMatchStatus] token refresh failed:", err.message);
    // Fall through with original token — Meta may still accept it.
  }

  // 2. Hit Meta for fresh details. Failure here returns stored values —
  // don't break the strategist flow if Meta is having a bad minute.
  let details;
  try {
    details = await getAudienceDetails(token, list.past_customers_audience_id);
  } catch (err) {
    console.warn("[refreshAudienceMatchStatus] Meta fetch failed:", err.message);
    return {
      match_count: list.meta_match_count ?? null,
      status: list.status,
      state: classifyAudienceStateLoose(looseArgs),
      refreshed: false,
    };
  }

  // Normalize the match count. Meta returns -1 when not done yet (treat as
  // unknown), or 0+ as a real result. When the response is the privacy floor
  // (lower===upper===1000), we store null for match_count — the is_floor
  // flag carries the "matched, exact hidden" signal. Old approach stored
  // 1000 or row_count cap; downstream code couldn't tell truth from floor.
  const raw = details.approximateCount;
  const isFloor = details.approximateCountIsPrivacyFloor === true;
  let freshCount;
  if (raw == null || raw < 0) {
    freshCount = null;
  } else if (isFloor) {
    freshCount = null;
  } else {
    freshCount = raw;
  }

  // 3. Update the row. We always persist Meta's authoritative signals
  // (delivery_status, operation_status, is_floor) — even on the rare case
  // where match_count is unchanged — because those drive every downstream
  // decision now.
  const patch = {
    updated_at: new Date().toISOString(),
    meta_delivery_status: details.deliveryStatus ?? null,
    meta_operation_status: details.operationStatus ?? null,
    meta_match_count_is_floor: isFloor,
  };
  const countChanged = freshCount !== list.meta_match_count;
  if (countChanged) patch.meta_match_count = freshCount;

  const { error: writeErr } = await supabase
    .from("customer_lists")
    .update(patch)
    .eq("id", listId)
    .eq("user_id", userId);
  if (writeErr) {
    console.warn("[refreshAudienceMatchStatus] write failed:", writeErr.message);
  }

  const finalCount = freshCount ?? (countChanged ? null : list.meta_match_count) ?? null;
  return {
    match_count: finalCount,
    status: list.status,
    state: classifyAudienceStateLoose({
      status: list.status,
      matchCount: finalCount,
      deliveryStatus: details.deliveryStatus,
      operationStatus: details.operationStatus,
      isFloor,
    }),
    refreshed: countChanged
      || details.deliveryStatus !== list.meta_delivery_status
      || details.operationStatus !== list.meta_operation_status
      || isFloor !== (list.meta_match_count_is_floor === true),
    // Meta's authoritative signals — callers patch the strategist's in-memory
    // contextSnapshot with these so decision_context sees the fresh state
    // within the same turn (otherwise the cached snapshot beats the DB write).
    delivery_status: details.deliveryStatus ?? null,
    operation_status: details.operationStatus ?? null,
    is_floor: isFloor,
  };
}
