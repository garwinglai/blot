/**
 * v5 Phase D: per-angle read-time rollup helper.
 *
 * Master §18 explicit: per-angle / per-hook rollups computed on read by
 * JOINing campaign_funnel_daily with creative_experiments. Denormalized
 * tables deferred to v1.1+ if read latency hurts.
 *
 * SCOPE NOTE — angle-only in Phase D.
 * The `creative_experiments` table has `angle_id` but no stable `hook_id`
 * column today (hooks live as a JSONB array on the row + per-ad
 * generated_ads.hookText strings). Hook bucketing requires a different join
 * path that the analyzer (Phase F) will own when it knows the hook
 * source-of-truth. Phase D ships angle-only; `byHook` returns an empty Map.
 *
 * Pure function — no DB query, no side effects. Caller passes both arrays.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §18 | confidence: HIGH (locked).
 */

const ZERO_METRICS = () => ({
  impressions: 0,
  video_3_sec_watched: 0,
  outbound_clicks: 0,
  link_clicks: 0,
  landing_page_views: 0,
  add_to_carts: 0,
  initiate_checkouts: 0,
  purchases: 0,
});

const SUM_FIELDS = Object.keys(ZERO_METRICS());

/**
 * @param {object} args
 * @param {Array<object>} args.funnelRows - rows from campaign_funnel_daily
 *   (must carry ad_id + the SUM_FIELDS columns).
 * @param {Array<{id: string, angle_id?: string, generated_ads?: Array<{id: string}>}>}
 *   args.creativeExperiments - rows from creative_experiments with their
 *   linked generated_ads (the join key from ad_id back to angle_id).
 * @returns {{ byAngle: Map<string, object>, byHook: Map<string, object> }}
 */
export function computePerAngleRollup({ funnelRows, creativeExperiments } = {}) {
  const byAngle = new Map();
  const byHook = new Map(); // empty in Phase D — see SCOPE NOTE.
  if (!Array.isArray(funnelRows) || funnelRows.length === 0) return { byAngle, byHook };

  const adIdToAngle = new Map();
  for (const exp of creativeExperiments || []) {
    const angleId = exp?.angle_id || "unassigned";
    for (const ad of exp?.generated_ads || []) {
      if (ad?.id) adIdToAngle.set(ad.id, angleId);
    }
  }

  for (const row of funnelRows) {
    const adId = row?.ad_id;
    const angleId = adIdToAngle.get(adId) || "unassigned";
    const bucket = byAngle.get(angleId) || ZERO_METRICS();
    for (const f of SUM_FIELDS) bucket[f] += Number(row?.[f] || 0);
    byAngle.set(angleId, bucket);
  }

  return { byAngle, byHook };
}
