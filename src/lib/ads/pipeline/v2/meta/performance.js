/**
 * Meta API — Performance data pull-back.
 *
 * Fetches ad-level insights from Meta and stores them in Supabase
 * alongside the generated_ads record. This enables the testing loop:
 *   generate → publish → measure → learn → generate better.
 *
 * Uses existing services/meta/insights.js functions.
 */

import {
  getInsightsWithBreakdowns,
  extractActionValue,
  ACTION_TYPES,
  DATE_PRESETS,
} from "@/services/meta/insights";

/**
 * Pull performance data for a single published ad and store it.
 *
 * @param {Object} opts
 * @param {string} opts.accessToken
 * @param {string} opts.metaAdId — Meta ad ID (from published mapping)
 * @param {string} opts.generatedAdId — our generated_ads row ID
 * @param {string} [opts.datePreset] — e.g. "last_7d", "last_30d"
 * @param {Object} supabase
 * @returns {Promise<Object>} performance summary
 */
export async function pullAdPerformance({
  accessToken,
  metaAdId,
  generatedAdId,
  datePreset = DATE_PRESETS.LAST_7_DAYS,
}, supabase) {

  console.log(`[Performance] Pulling insights for ad ${metaAdId}...`);

  const insights = await getInsightsWithBreakdowns(accessToken, metaAdId, {
    datePreset,
    fields: [
      "spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm",
      "actions", "action_values", "purchase_roas",
      "quality_ranking", "engagement_rate_ranking", "conversion_rate_ranking",
    ].join(","),
  });

  const row = insights.data?.[0] || {};

  const performance = {
    spend: row.spend || 0,
    impressions: row.impressions || 0,
    reach: row.reach || 0,
    clicks: row.clicks || 0,
    ctr: row.ctr || 0,
    cpc: row.cpc || 0,
    cpm: row.cpm || 0,
    purchases: extractActionValue(row.raw?.actions, ACTION_TYPES.PURCHASE),
    addToCarts: extractActionValue(row.raw?.actions, ACTION_TYPES.ADD_TO_CART),
    landingPageViews: extractActionValue(row.raw?.actions, ACTION_TYPES.LANDING_PAGE_VIEW),
    roas: row.purchaseRoas?.[0]?.value ? parseFloat(row.purchaseRoas[0].value) : 0,
    qualityRanking: row.qualityRanking || null,
    engagementRateRanking: row.engagementRateRanking || null,
    conversionRateRanking: row.conversionRateRanking || null,
    fetchedAt: new Date().toISOString(),
    datePreset,
  };

  // Store in Supabase
  if (supabase && generatedAdId) {
    await supabase
      .from("generated_ads")
      .update({
        quality_scores: performance,
      })
      .eq("id", generatedAdId);

    console.log(`[Performance] Stored for ${generatedAdId}: CTR=${performance.ctr}, ROAS=${performance.roas}`);
  }

  return performance;
}

/**
 * Pull performance for all published v2 ads for a user.
 *
 * Useful for batch updates — e.g. a daily cron job.
 *
 * @param {string} accessToken
 * @param {Object} supabase
 * @param {string} userId
 * @param {string} [datePreset]
 * @returns {Promise<{ updated: number, errors: number }>}
 */
export async function pullAllPerformance(accessToken, supabase, userId, datePreset) {
  // Find all published v2 ads
  const { data: ads, error } = await supabase
    .from("generated_ads")
    .select("id, metadata")
    .eq("user_id", userId)
    .eq("status", "exported")
    .gte("generation_version", 5);

  if (error || !ads?.length) {
    console.log(`[Performance] No published v2 ads to update`);
    return { updated: 0, errors: 0 };
  }

  let updated = 0;
  let errors = 0;

  for (const ad of ads) {
    const metaAdId = ad.metadata?.meta_ad_id;
    if (!metaAdId) continue;

    try {
      await pullAdPerformance({
        accessToken,
        metaAdId,
        generatedAdId: ad.id,
        datePreset,
      }, supabase);
      updated++;
    } catch (err) {
      console.error(`[Performance] Failed for ${ad.id}:`, err.message);
      errors++;
    }
  }

  console.log(`[Performance] Batch done: ${updated} updated, ${errors} errors`);
  return { updated, errors };
}
