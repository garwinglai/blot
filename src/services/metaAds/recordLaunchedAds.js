/**
 * Record what a launch put on Meta: one meta_ads row per Meta ad the push created.
 *
 * EVERY Meta ad, not one per creative. A creative routed into two ad sets becomes two Meta
 * ads, and the old record kept only the first, so the second ran untracked.
 *
 * Each Meta ad also gets its first meta_ad_versions row: the ad_creatives version it
 * launched with. That row is where the ad's words, picture and angle live; nothing here
 * copies them. Later changes (Ads Manager, or a live edit) add versions.
 *
 * Never throws: by the time this runs the ads exist on Meta, and the caller must still mark
 * the plan launched. A failed write is returned and logged loudly instead.
 */

/**
 * @param {Object} p
 * @param {Object} p.supabase
 * @param {string} p.userId
 * @param {string} p.planId
 * @param {Array}  p.campaignResults — pushPlanToMeta's result.campaignResults
 * @param {(r: Object) => string|null} p.entityIdFor — the internal campaigns.id for a result
 * @param {Array}  p.generatedAds — the launch rows (pushRows), to map each Meta ad to its draft
 * @param {Record<number, string>} [p.creativeIds] — ad_index → ad_creatives id (loadPushCreatives)
 * @returns {Promise<{ recorded: number, skipped: number, error?: string }>}
 */
export async function recordLaunchedAds({ supabase, userId, planId, campaignResults, entityIdFor, generatedAds, creativeIds = {} }) {
  const rows = launchedAdRows({ userId, planId, campaignResults, entityIdFor, generatedAds });
  const total = (campaignResults || []).reduce((n, r) => n + (r.createdAds || []).length, 0);
  if (!rows.length) return { recorded: 0, skipped: total };
  const { error } = await supabase.from("meta_ads").insert(rows);
  if (error) {
    console.error("[recordLaunchedAds] meta_ads insert failed — launched ads are UNRECORDED:", {
      planId, metaAdIds: rows.map((r) => r.meta_ad_id), error: error.message,
    });
    return { recorded: 0, skipped: total, error: error.message };
  }
  const versions = firstVersions(rows, creativeIds, mediaKeys(generatedAds));
  const { error: vErr } = versions.length ? await supabase.from("meta_ad_versions").insert(versions) : { error: null };
  if (vErr) {
    console.error("[recordLaunchedAds] meta_ad_versions insert failed — ads recorded without their content link:", {
      planId, error: vErr.message,
    });
    return { recorded: rows.length, skipped: total - rows.length, error: vErr.message };
  }
  return { recorded: rows.length, skipped: total - rows.length };
}

/**
 * Each launched ad's first version: the draft creative it launched with, and the picture
 * Meta was given (so a later picture swap in Ads Manager can be told apart from a words-only
 * change). Pure.
 */
export function firstVersions(rows, creativeIds = {}, mediaKeyByIndex = {}) {
  return rows.map((r) => ({
    user_id: r.user_id,
    meta_ad_id: r.meta_ad_id,
    creative_id: r.ad_index != null ? creativeIds[r.ad_index] || null : null,
    meta_creative_id: r.meta_creative_id,
    meta_media_key: r.ad_index != null ? mediaKeyByIndex[r.ad_index] || null : null,
    shown_from: r.launched_at,
    changed_by: "blot",
  }));
}

/** ad_index → the image hash the push uploaded for it (ensureMetaImageHashes). */
function mediaKeys(generatedAds) {
  const out = {};
  for (const a of generatedAds || []) {
    const m = a?.metadata || {};
    if (m.ad_index != null && m.meta_image_hash) out[m.ad_index] = m.meta_image_hash;
  }
  return out;
}

/** The rows, pure. A Meta ad whose campaign has no internal row cannot be linked and is skipped. */
export function launchedAdRows({ userId, planId, campaignResults, entityIdFor, generatedAds }) {
  const byId = new Map((generatedAds || []).map((a) => [a.id, a]));
  const launchedAt = new Date().toISOString();
  const rows = [];
  for (const result of campaignResults || []) {
    const campaignId = entityIdFor(result);
    if (!campaignId) continue;
    for (const ad of result.createdAds || []) {
      if (!ad?.metaAdId) continue;
      const source = byId.get(ad.generatedAdId);
      rows.push({
        user_id: userId,
        campaign_id: campaignId,
        plan_id: planId,
        ad_index: source?.metadata?.ad_index ?? null,
        meta_ad_id: String(ad.metaAdId),
        meta_adset_id: ad.metaAdSetId ? String(ad.metaAdSetId) : null,
        meta_creative_id: ad.metaCreativeId ? String(ad.metaCreativeId) : null,
        name: ad.name || null,
        source: "plan_launch",
        strategy: source?.strategy || null,
        launched_at: launchedAt,
      });
    }
  }
  return rows;
}
