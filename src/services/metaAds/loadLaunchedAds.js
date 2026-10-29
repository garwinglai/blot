/**
 * Every ad Blot put on Meta, with what it was testing — the ONE read for "what is this
 * live ad?".
 *
 * meta_ads holds the Meta facts (which ad, which ad set, when, the bet stamped at launch).
 * The ad's words, picture and angle stay on the draft creative it came from (plan_id +
 * ad_index), so they are read from there rather than copied.
 *
 * ⚠️ ONE READER ON PURPOSE. The ledger, the creative history, the genome and the learnings
 * each used to rebuild this join their own way from the launch photocopy, and each got a
 * different piece wrong (an `angle` column that does not exist, copy that was never on the
 * row, a Meta id matched against a row id). Ask here.
 *
 * Imported ads were not made by Blot and have no row: callers read those live from Meta.
 */

import { deriveAngleId } from "@/lib/ads/cohortDraft/pushRows";

/**
 * @param {Object} supabase
 * @param {string} userId
 * @param {{ metaAdIds?: string[], planIds?: string[], campaignId?: string }} scope — at least one
 * @returns {Promise<Array<{ meta_ad_id, meta_adset_id, campaign_id, plan_id, ad_index, source,
 *   name, launched_at, strategy, creative: object|null }>>}
 */
export async function loadLaunchedAds(supabase, userId, { metaAdIds, planIds, campaignId } = {}) {
  if (!supabase || !userId) return [];
  const ids = [...new Set((metaAdIds || []).filter(Boolean).map(String))];
  const plans = [...new Set((planIds || []).filter(Boolean))];
  if (!ids.length && !plans.length && !campaignId) return [];

  let q = supabase
    .from("meta_ads")
    .select("meta_ad_id, meta_adset_id, campaign_id, plan_id, ad_index, source, name, launched_at, strategy")
    .eq("user_id", userId);
  if (ids.length) q = q.in("meta_ad_id", ids);
  if (plans.length) q = q.in("plan_id", plans);
  if (campaignId) q = q.eq("campaign_id", campaignId);
  const { data: rows, error } = await q.order("launched_at", { ascending: true });
  if (error) {
    console.error("[loadLaunchedAds] meta_ads read failed:", error.message);
    return [];
  }
  if (!rows?.length) return [];

  const creativeAt = await draftCreativesFor(supabase, userId, rows.map((r) => r.plan_id));
  return rows.map((r) => ({
    ...r,
    creative: r.plan_id != null && r.ad_index != null
      ? creativeFacts(creativeAt.get(`${r.plan_id}:${r.ad_index}`))
      : null,
  }));
}

/** plan_id:ad_index → the draft creative, for every plan named. */
async function draftCreativesFor(supabase, userId, planIds) {
  const plans = [...new Set(planIds.filter(Boolean))];
  const out = new Map();
  if (!plans.length) return out;
  const { data: drafts } = await supabase
    .from("creative_cohort_drafts")
    .select("plan_id, creatives")
    .eq("user_id", userId)
    .in("plan_id", plans);
  for (const d of drafts || []) {
    for (const c of Array.isArray(d.creatives) ? d.creatives : []) {
      if (c?.ad_index != null) out.set(`${d.plan_id}:${c.ad_index}`, c);
    }
  }
  return out;
}

/** What a reader needs from a draft creative. Null when the draft is gone. */
export function creativeFacts(c) {
  if (!c) return null;
  return {
    angle: c.angle?.label || null,
    angle_id: c.angle ? deriveAngleId(c.angle) : null,
    hook: c.angle?.hook || null,
    headline: firstText(c.copy?.headlines),
    primary_text: firstText(c.copy?.primary_texts),
    cta: c.cta || null,
    media_type: c.media_type || "image",
    asset_id: c.asset_id || null,
  };
}

function firstText(arr) {
  for (const v of Array.isArray(arr) ? arr : []) {
    if (typeof v?.text === "string" && v.text.trim()) return v.text.trim();
  }
  return null;
}
