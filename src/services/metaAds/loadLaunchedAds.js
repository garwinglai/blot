/**
 * Every ad Blot put on Meta, with what it was testing — the ONE read for "what is this
 * live ad?".
 *
 * meta_ads holds the Meta facts (which ad, which ad set, when, the bet stamped at launch).
 * meta_ad_versions says which content each ad showed from when — a change in Ads Manager
 * or a live edit from Blot adds one. The content itself is an ad_creatives row. So an ad's
 * words are the version it is showing NOW, and `versions` is the whole history, which is
 * what lets results be split before and after an edit.
 *
 * ⚠️ ONE READER ON PURPOSE. The ledger, the creative history, the genome and the learnings
 * each used to rebuild this join their own way from the launch photocopy, and each got a
 * different piece wrong (an `angle` column that does not exist, copy that was never on the
 * row, a Meta id matched against a row id). Ask here.
 *
 * Imported ads were not made by Blot and have no row: callers read those live from Meta.
 */

import { deriveAngleId } from "@/lib/ads/cohortDraft/pushRows";
import { loadCreativesById, loadDraftsForPlans } from "@/lib/ads/cohortDraft/draftStore";

/**
 * @param {Object} supabase
 * @param {string} userId
 * @param {{ metaAdIds?: string[], planIds?: string[], campaignId?: string }} scope — at least one
 * @returns {Promise<Array<{ meta_ad_id, meta_adset_id, campaign_id, plan_id, ad_index, source,
 *   name, launched_at, strategy, creative_id: string|null, creative: object|null,
 *   previous_creative: object|null — what it said before its latest edit,
 *   versions: Array<{ creative_id, meta_creative_id, shown_from, changed_by }> }>>}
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

  const versionsByAd = await versionsFor(supabase, userId, rows.map((r) => r.meta_ad_id));
  // The current version, and the one it replaced (what an edited ad said before its edit).
  const wantedIds = rows.flatMap((r) => (versionsByAd.get(r.meta_ad_id) || []).slice(-2).map((v) => v.creative_id)).filter(Boolean);
  const [byId, slotCreative] = await Promise.all([
    loadCreativesById(supabase, userId, wantedIds),
    // An ad with no version yet (recorded before versions existed) reads its draft slot.
    slotCreativesFor(supabase, userId, rows.filter((r) => !versionsByAd.get(r.meta_ad_id)?.length)),
  ]);
  return rows.map((r) => {
    const versions = versionsByAd.get(r.meta_ad_id) || [];
    const currentId = versions.at(-1)?.creative_id || null;
    const body = currentId ? byId.get(currentId)?.body : slotCreative.get(`${r.plan_id}:${r.ad_index}`);
    const previousId = versions.length > 1 ? versions.at(-2)?.creative_id : null;
    return {
      ...r, versions, creative_id: currentId, creative: creativeFacts(body || null),
      previous_creative: previousId ? creativeFacts(byId.get(previousId)?.body || null) : null,
    };
  });
}

/** meta_ad_id → its versions, oldest first. */
async function versionsFor(supabase, userId, metaAdIds) {
  const out = new Map();
  if (!metaAdIds.length) return out;
  const { data, error } = await supabase.from("meta_ad_versions")
    .select("meta_ad_id, creative_id, meta_creative_id, shown_from, changed_by")
    .eq("user_id", userId).in("meta_ad_id", metaAdIds).order("shown_from", { ascending: true });
  if (error) {
    console.error("[loadLaunchedAds] meta_ad_versions read failed:", error.message);
    return out;
  }
  for (const v of data || []) {
    if (!out.has(v.meta_ad_id)) out.set(v.meta_ad_id, []);
    out.get(v.meta_ad_id).push(v);
  }
  return out;
}

/** plan_id:ad_index → the current draft creative, for ads with no recorded version. */
async function slotCreativesFor(supabase, userId, rows) {
  const out = new Map();
  const planIds = rows.map((r) => r.plan_id).filter(Boolean);
  if (!planIds.length) return out;
  for (const d of await loadDraftsForPlans(supabase, userId, planIds)) {
    for (const c of d.creatives) out.set(`${d.plan_id}:${c.ad_index}`, c);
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
