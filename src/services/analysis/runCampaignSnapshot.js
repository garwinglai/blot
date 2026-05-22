/**
 * Layer 1 — Deterministic snapshot pipeline.
 *
 * Assembles the input snapshot that every analyzer pass + the LLM
 * analyst consume. All numbers come from existing metrics tables; no
 * LLM, no projection, no smoothing. Pure read-only across:
 *   - campaigns                  (status, meta_campaign_id)
 *   - campaign_metrics_daily     (per-entity daily aggregates)
 *   - campaign_funnel_daily      (per-ad daily funnel events)
 *   - generated_ads              (ad record + assignment)
 *   - pixel_health_snapshots     (CAPI / EMQ)
 *   - ad_outcomes                (recent verdicts — for hysteresis)
 *
 * The snapshot is INTENTIONALLY flat + dehydrated — passes shouldn't
 * have to know how to query data. They read snapshot[x.y.z] paths.
 *
 * Window: caller passes `days` (default 7). All daily aggregates are
 * summed across the window; rates (ctr, hook_rate, etc.) are
 * recomputed from the sums so a couple of zero-spend days don't drag
 * the average wrong direction.
 */

/** Sum across array of objects, returning a number; null-safe. */
function sumNum(arr, key) {
  return (arr || []).reduce((acc, r) => acc + (Number(r?.[key]) || 0), 0);
}

/** ratio helper — returns null when denom is 0 (avoid Infinity in JSON). */
function safeDiv(numerator, denominator) {
  if (!denominator || denominator <= 0) return null;
  return numerator / denominator;
}

/** ISO date N days ago (UTC midnight). */
function _isoDaysAgo(days) {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

/**
 * @param {Object} args
 * @param {Object} args.supabase - server or admin client (caller chooses RLS scope)
 * @param {string} args.planId - campaign_plans.id (drives campaign discovery)
 * @param {string} [args.metaCampaignId] - optional explicit meta_campaign_id
 * @param {string} args.userId - for ad_outcomes + pixel snapshots
 * @param {number} [args.days=7] - rollup window
 * @returns {Promise<Snapshot>}
 */
export async function runCampaignSnapshot({
  supabase,
  planId,
  metaCampaignId = null,
  userId,
  days = 7,
}) {
  if (!supabase || !planId || !userId) {
    return _emptySnapshot({ planId, userId, reason: "missing inputs" });
  }

  // ── Campaign lookup
  let campaign = null;
  if (metaCampaignId) {
    const { data } = await supabase
      .from("campaigns")
      .select("id, meta_campaign_id, status, source, name, created_at, resume_at")
      .eq("user_id", userId)
      .eq("meta_campaign_id", metaCampaignId)
      .maybeSingle();
    campaign = data || null;
  }
  if (!campaign) {
    // Fallback: find by plan_id via campaign_plans linkage
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("id, plan_data")
      .eq("id", planId)
      .maybeSingle();
    const planMetaId = plan?.plan_data?.meta_campaign_id || null;
    if (planMetaId) {
      const { data } = await supabase
        .from("campaigns")
        .select("id, meta_campaign_id, status, source, name, created_at, resume_at")
        .eq("user_id", userId)
        .eq("meta_campaign_id", planMetaId)
        .maybeSingle();
      campaign = data || null;
    }
  }

  if (!campaign?.meta_campaign_id) {
    return _emptySnapshot({ planId, userId, reason: "campaign not pushed yet" });
  }

  const sinceIso = _isoDaysAgo(days);
  const metaCampaign = campaign.meta_campaign_id;

  // ── Daily metrics rollup (all entity types in one query, partition in JS)
  const { data: rawMetrics } = await supabase
    .from("campaign_metrics_daily")
    .select("entity_type, entity_id, adset_id, date, spend_cents, impressions, reach, clicks, conversions, conversion_value_cents, roas, ctr, cpm_cents, frequency, effective_status, quality_ranking, engagement_ranking, conversion_ranking, link_clicks, landing_page_views, add_to_carts, initiate_checkouts, purchases, video_3_sec_watched, video_thruplay_watched, video_p25_watched, video_p50_watched, video_p75_watched, video_p95_watched, outbound_clicks")
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaign)
    .gte("date", sinceIso);

  const metricRows = rawMetrics || [];
  const adRows = metricRows.filter((r) => r.entity_type === "ad");
  const adsetRows = metricRows.filter((r) => r.entity_type === "adset");
  const campaignRows = metricRows.filter((r) => r.entity_type === "campaign");

  // ── Funnel rollup (per-ad daily)
  const { data: funnelRows } = await supabase
    .from("campaign_funnel_daily")
    .select("ad_id, date, impressions, link_clicks, landing_page_views, add_to_carts, initiate_checkouts, purchases, video_3_sec_watched, video_thruplay_watched, outbound_clicks")
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaign)
    .gte("date", sinceIso);
  const funnelByAd = _groupBy(funnelRows || [], "ad_id");

  // ── Per-ad rollups
  const adsByEntity = _groupBy(adRows, "entity_id");
  const ads = Object.entries(adsByEntity).map(([entityId, rows]) => {
    const impressions = sumNum(rows, "impressions");
    const clicks = sumNum(rows, "clicks");
    const conversions = sumNum(rows, "conversions");
    const spendCents = sumNum(rows, "spend_cents");
    const revenueCents = sumNum(rows, "conversion_value_cents");
    const reach = sumNum(rows, "reach");

    const fRows = funnelByAd[entityId] || [];
    const linkClicks = sumNum(fRows, "link_clicks");
    const lpViews = sumNum(fRows, "landing_page_views");
    const v3sec = sumNum(fRows, "video_3_sec_watched");
    const thruplay = sumNum(fRows, "video_thruplay_watched");
    const atc = sumNum(fRows, "add_to_carts");
    const checkouts = sumNum(fRows, "initiate_checkouts");
    const purchases = sumNum(fRows, "purchases");

    return {
      ad_id: entityId,
      ad_set_id: rows[0]?.adset_id || null,
      effective_status: rows[rows.length - 1]?.effective_status || null,
      quality_ranking: rows[rows.length - 1]?.quality_ranking || null,
      days_in_window: rows.length,
      impressions,
      reach,
      clicks,
      link_clicks: linkClicks,
      landing_page_views: lpViews,
      add_to_carts: atc,
      initiate_checkouts: checkouts,
      purchases,
      conversions,
      spend_cents: spendCents,
      revenue_cents: revenueCents,
      ctr: safeDiv(clicks, impressions),
      hook_rate: safeDiv(v3sec, impressions),
      thruplay_rate: safeDiv(thruplay, impressions),
      lp_view_rate: safeDiv(lpViews, linkClicks),
      atc_rate: safeDiv(atc, lpViews),
      checkout_rate: safeDiv(checkouts, atc),
      purchase_rate: safeDiv(purchases, checkouts),
      frequency: rows[rows.length - 1]?.frequency ?? safeDiv(impressions, reach),
      cpa_cents: conversions > 0 ? Math.round(spendCents / conversions) : null,
      roas: safeDiv(revenueCents, spendCents),
    };
  });

  // ── Per-ad-set rollups
  const adsetsByEntity = _groupBy(adsetRows, "entity_id");
  const adSets = Object.entries(adsetsByEntity).map(([entityId, rows]) => {
    const impressions = sumNum(rows, "impressions");
    const clicks = sumNum(rows, "clicks");
    const conversions = sumNum(rows, "conversions");
    const spendCents = sumNum(rows, "spend_cents");
    const revenueCents = sumNum(rows, "conversion_value_cents");
    return {
      ad_set_id: entityId,
      effective_status: rows[rows.length - 1]?.effective_status || null,
      impressions,
      clicks,
      conversions,
      spend_cents: spendCents,
      revenue_cents: revenueCents,
      ctr: safeDiv(clicks, impressions),
      cpa_cents: conversions > 0 ? Math.round(spendCents / conversions) : null,
      roas: safeDiv(revenueCents, spendCents),
    };
  });

  // ── Campaign rollup
  const campaignRow = {
    impressions: sumNum(campaignRows, "impressions") || sumNum(adRows, "impressions"),
    clicks: sumNum(campaignRows, "clicks") || sumNum(adRows, "clicks"),
    conversions: sumNum(campaignRows, "conversions") || sumNum(adRows, "conversions"),
    spend_cents: sumNum(campaignRows, "spend_cents") || sumNum(adRows, "spend_cents"),
    revenue_cents: sumNum(campaignRows, "conversion_value_cents") || sumNum(adRows, "conversion_value_cents"),
  };
  const campaignRollup = {
    status: campaign.status,
    name: campaign.name,
    created_at: campaign.created_at,
    days_running: _daysSince(campaign.created_at),
    ...campaignRow,
    ctr: safeDiv(campaignRow.clicks, campaignRow.impressions),
    cpa_cents: campaignRow.conversions > 0 ? Math.round(campaignRow.spend_cents / campaignRow.conversions) : null,
    roas: safeDiv(campaignRow.revenue_cents, campaignRow.spend_cents),
  };

  // ── Funnel waterfall (campaign-level)
  const funnel = _aggregateFunnel(funnelRows || []);

  // ── Pixel health (most recent snapshot)
  const { data: pixelSnapshot } = await supabase
    .from("pixel_health_snapshots")
    .select("snapshot_date, emq_scores, capi_coverage, last_fired_per_event")
    .eq("user_id", userId)
    .order("snapshot_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  // ── Recent ad_outcomes (for hysteresis / "we already killed this")
  const { data: recentOutcomes } = await supabase
    .from("ad_outcomes")
    .select("ad_id, verdict, trigger_fired, verdict_at, metrics_at_verdict")
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaign)
    .gte("verdict_at", _isoDaysAgo(days))
    .order("verdict_at", { ascending: false })
    .limit(50);

  return {
    plan_id: planId,
    user_id: userId,
    campaign: {
      id: campaign.id,
      meta_campaign_id: metaCampaign,
      ...campaignRollup,
    },
    data_window: {
      start_iso: sinceIso,
      end_iso: new Date().toISOString().slice(0, 10),
      days,
    },
    funnel,
    ad_sets: adSets,
    ads,
    pixel_health: pixelSnapshot
      ? {
          snapshot_date: pixelSnapshot.snapshot_date,
          emq_scores: pixelSnapshot.emq_scores || null,
          capi_coverage: pixelSnapshot.capi_coverage || null,
        }
      : null,
    recent_outcomes: recentOutcomes || [],
    skipped: false,
  };
}

function _aggregateFunnel(rows) {
  return {
    impressions: sumNum(rows, "impressions"),
    link_clicks: sumNum(rows, "link_clicks"),
    landing_page_views: sumNum(rows, "landing_page_views"),
    add_to_carts: sumNum(rows, "add_to_carts"),
    initiate_checkouts: sumNum(rows, "initiate_checkouts"),
    purchases: sumNum(rows, "purchases"),
    video_3_sec_watched: sumNum(rows, "video_3_sec_watched"),
    video_thruplay_watched: sumNum(rows, "video_thruplay_watched"),
  };
}

function _groupBy(arr, key) {
  const out = {};
  for (const r of arr) {
    const k = r?.[key];
    if (k == null) continue;
    if (!out[k]) out[k] = [];
    out[k].push(r);
  }
  return out;
}

function _daysSince(iso) {
  if (!iso) return null;
  const start = new Date(iso).getTime();
  if (!Number.isFinite(start)) return null;
  return Math.floor((Date.now() - start) / (24 * 60 * 60 * 1000));
}

function _emptySnapshot({ planId, userId, reason }) {
  return {
    plan_id: planId,
    user_id: userId,
    skipped: true,
    skip_reason: reason,
    campaign: null,
    data_window: null,
    funnel: null,
    ad_sets: [],
    ads: [],
    pixel_health: null,
    recent_outcomes: [],
  };
}

// Exported for tests
export const __test__ = {
  sumNum,
  safeDiv,
  _isoDaysAgo,
  _aggregateFunnel,
  _groupBy,
  _daysSince,
};
