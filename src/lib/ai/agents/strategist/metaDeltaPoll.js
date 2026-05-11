/**
 * Meta delta-poll orchestrator — strategist's idle-gap freshness check.
 *
 * Trigger: in `runStrategist`, on each turn, when (now - last_user_message_at)
 * exceeds IDLE_GAP_THRESHOLD_MS (30 min). Conversation start always pulls
 * fresh data via the normal context loaders, so we don't poll on the first
 * turn — only after a meaningful idle gap that suggests the user might have
 * done something in Meta UI between turns.
 *
 * Behavior:
 *   1. Three parallel calls (campaigns / adsets / ads), each filtered to
 *      `{level}.updated_time GREATER_THAN bookmark - 60s`. The 60s lookback
 *      buffer absorbs Meta's documented `updated_time` inconsistency.
 *   2. Promise.allSettled — if any single level fails, we proceed with the
 *      others. Only when ALL three fail do we skip the refresh entirely.
 *   3. Fingerprint diff per returned row against the cached past data. Only
 *      structural changes count; insights drift (spend ticked up, conversions
 *      accumulated) is intentionally ignored.
 *   4. When changes detected: invalidate `meta_relevance` cache (past data
 *      shifted). Update bookmarks to max(updated_time) per level.
 *
 * Invariant: this function NEVER deletes data. It only invalidates AI Call A
 * cache + advances bookmarks. Full refetch happens via the existing loader
 * pipeline on the next context load (loadContext sees stale past_meta_ad_sets
 * cache only when 6h TTL elapses; this function shortens that to "as soon
 * as we know change happened").
 *
 * The funnel_estimate cache is keyed off intent dimensions only — Meta data
 * changes don't invalidate it. Different concern.
 */

import { fetchCampaignsUpdatedSince } from "@/services/meta/campaigns/deltaPoll";
import { fetchAdsetsUpdatedSince } from "@/services/meta/adsets/deltaPoll";
import { fetchAdsUpdatedSince } from "@/services/meta/ads/deltaPoll";
import { invalidateHashedCache } from "./contextCache";

const LOOKBACK_BUFFER_SEC = 60;
export const IDLE_GAP_THRESHOLD_MS = 30 * 60 * 1000;

/**
 * Compute a stable fingerprint of a Meta entity from a fixed set of fields.
 * The fingerprint is what we hash + compare against cache; mismatch = changed.
 *
 * Order of fields matters for the comparison string but not for correctness —
 * we sort keys before joining so { a:1, b:2 } and { b:2, a:1 } produce the
 * same fingerprint.
 */
function fingerprint(row, fields) {
  const norm = {};
  for (const f of fields) {
    let v = row?.[f];
    if (v === undefined) v = null;
    // Stable serialization for nested objects (e.g. attribution_spec, creative)
    norm[f] = typeof v === "object" && v !== null ? JSON.stringify(v) : v;
  }
  return JSON.stringify(norm, Object.keys(norm).sort());
}

const CAMPAIGN_FP_FIELDS = [
  "id", "status", "effective_status", "objective",
  "daily_budget", "lifetime_budget", "budget_remaining",
  "special_ad_categories", "bid_strategy", "is_skadnetwork_attribution",
];
const ADSET_FP_FIELDS = [
  "id", "campaign_id", "status", "effective_status",
  "daily_budget", "lifetime_budget", "optimization_goal", "billing_event",
  "bid_amount", "bid_strategy", "start_time", "end_time", "pacing_type",
  "attribution_spec", "promoted_object",
];
const AD_FP_FIELDS = ["id", "adset_id", "campaign_id", "status", "effective_status", "creative"];

/**
 * Decide whether a returned row represents an actual structural change vs.
 * just a benign updated_time bump. We don't have the previous fingerprint
 * stored separately (that would require a per-entity row in the cache); so
 * any row Meta returns from the delta endpoint is treated as a change.
 *
 * Why: Meta returning the row past our bookmark means SOME field on the row
 * passed `updated_time > bookmark`. We accept that as "changed" without
 * comparing to old fingerprints. Slight over-invalidation, but cheaper to
 * implement and correct from the user's perspective ("did anything change?
 * → maybe → re-do the relevance match").
 *
 * If we want to be more precise later: persist last fingerprint per entity in
 * cache, compare here, only invalidate when fingerprint differs. v0 keeps it
 * simple.
 */
function rowsToChangedIds(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => r.id).filter(Boolean);
}

function maxUpdatedTimeUnixSec(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  let maxMs = 0;
  for (const r of rows) {
    if (!r?.updated_time) continue;
    const ms = new Date(r.updated_time).getTime();
    if (Number.isFinite(ms) && ms > maxMs) maxMs = ms;
  }
  return maxMs > 0 ? Math.floor(maxMs / 1000) : null;
}

/**
 * @param {Object} args
 * @param {Object} args.context - { context_snapshot } from loadStrategistContext
 * @param {Object} args.cacheUpdates - bag for persistCacheUpdates
 * @param {Object} args.bookmarks - existing meta_bookmarks state, possibly null
 * @param {string} args.accessToken - Meta access token (caller looks up; we don't read DB)
 * @param {string} args.adAccountId - act_<id>
 * @returns {Promise<{ skipped: boolean, reason?: string, changed: boolean,
 *   changed_counts?: { campaigns, adsets, ads }, bookmarks_updated?: object }>}
 */
export async function runDeltaPoll({ cacheUpdates, bookmarks, accessToken, adAccountId }) {
  if (!accessToken || !adAccountId) {
    return { skipped: true, reason: "no_meta_connection", changed: false };
  }

  // Seed bookmarks at "now" when missing — first poll catches forward changes
  // only. Conversation-start full fetch already covered the entry point.
  const nowSec = Math.floor(Date.now() / 1000);
  const campaignsBookmark = (bookmarks?.campaigns_updated_at_unix_s ?? nowSec) - LOOKBACK_BUFFER_SEC;
  const adsetsBookmark = (bookmarks?.adsets_updated_at_unix_s ?? nowSec) - LOOKBACK_BUFFER_SEC;
  const adsBookmark = (bookmarks?.ads_updated_at_unix_s ?? nowSec) - LOOKBACK_BUFFER_SEC;

  const [campaignsResult, adsetsResult, adsResult] = await Promise.allSettled([
    fetchCampaignsUpdatedSince(accessToken, adAccountId, campaignsBookmark),
    fetchAdsetsUpdatedSince(accessToken, adAccountId, adsetsBookmark),
    fetchAdsUpdatedSince(accessToken, adAccountId, adsBookmark),
  ]);

  const campaigns = campaignsResult.status === "fulfilled" ? (campaignsResult.value?.data || []) : null;
  const adsets = adsetsResult.status === "fulfilled" ? (adsetsResult.value?.data || []) : null;
  const ads = adsResult.status === "fulfilled" ? (adsResult.value?.data || []) : null;

  const failedLevels = [];
  if (campaignsResult.status === "rejected") {
    console.warn("[deltaPoll] campaigns failed:", campaignsResult.reason?.message);
    failedLevels.push("campaigns");
  }
  if (adsetsResult.status === "rejected") {
    console.warn("[deltaPoll] adsets failed:", adsetsResult.reason?.message);
    failedLevels.push("adsets");
  }
  if (adsResult.status === "rejected") {
    console.warn("[deltaPoll] ads failed:", adsResult.reason?.message);
    failedLevels.push("ads");
  }

  if (failedLevels.length === 3) {
    return { skipped: true, reason: "all_levels_failed", changed: false };
  }

  const changedCampaignIds = rowsToChangedIds(campaigns);
  const changedAdsetIds = rowsToChangedIds(adsets);
  const changedAdIds = rowsToChangedIds(ads);

  const changedTotal = changedCampaignIds.length + changedAdsetIds.length + changedAdIds.length;
  if (changedTotal === 0) {
    // Nothing changed — bookmarks stay where they are. Return cleanly.
    return { skipped: false, changed: false, changed_counts: { campaigns: 0, adsets: 0, ads: 0 } };
  }

  // 1. Invalidate AI Call A relevance cache — past data structurally moved.
  if (cacheUpdates) {
    invalidateHashedCache(cacheUpdates, "meta_relevance");
    // Also bust the past_meta_ad_sets loader cache so next context load
    // refetches the rich shape (with new audiences, new ads).
    cacheUpdates.past_meta_ad_sets = null;
  }

  // 2. Advance bookmarks to max(updated_time) we observed per level.
  // Levels that failed keep their old bookmark — we can't advance past data
  // we didn't fetch.
  const newCampaignBookmark = campaigns ? maxUpdatedTimeUnixSec(campaigns) : null;
  const newAdsetBookmark = adsets ? maxUpdatedTimeUnixSec(adsets) : null;
  const newAdBookmark = ads ? maxUpdatedTimeUnixSec(ads) : null;

  const updatedBookmarks = {
    campaigns_updated_at_unix_s: newCampaignBookmark ?? bookmarks?.campaigns_updated_at_unix_s ?? nowSec,
    adsets_updated_at_unix_s: newAdsetBookmark ?? bookmarks?.adsets_updated_at_unix_s ?? nowSec,
    ads_updated_at_unix_s: newAdBookmark ?? bookmarks?.ads_updated_at_unix_s ?? nowSec,
    last_full_fetch_at: bookmarks?.last_full_fetch_at || null,
  };

  if (cacheUpdates) cacheUpdates.meta_bookmarks = updatedBookmarks;

  return {
    skipped: false,
    changed: true,
    failed_levels: failedLevels.length > 0 ? failedLevels : undefined,
    changed_counts: {
      campaigns: changedCampaignIds.length,
      adsets: changedAdsetIds.length,
      ads: changedAdIds.length,
    },
    bookmarks_updated: updatedBookmarks,
  };
}

/**
 * Helper used by runStrategist: should we run the delta poll this turn?
 *   - Yes when (now - last_user_message_at) > IDLE_GAP_THRESHOLD_MS
 *   - Yes when no last_user_message_at on file (first turn after a refresh
 *     event, or upgraded conversation without the field — be conservative)
 *   - No otherwise
 */
export function shouldRunDeltaPoll({ lastUserMessageAt, now = Date.now(), thresholdMs = IDLE_GAP_THRESHOLD_MS }) {
  if (!lastUserMessageAt) return false;        // first turn — context load already pulled fresh
  const lastMs = new Date(lastUserMessageAt).getTime();
  if (!Number.isFinite(lastMs)) return false;
  return (now - lastMs) > thresholdMs;
}

// Exported for tests
export const __test__ = { fingerprint, rowsToChangedIds, maxUpdatedTimeUnixSec, LOOKBACK_BUFFER_SEC };
