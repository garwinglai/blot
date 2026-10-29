/**
 * syncAdVersions — make Blot's record of each live ad match what Meta is showing.
 *
 * Meta lets anyone edit a live ad's words, picture or link in Ads Manager. It stays the
 * same ad (same id, same results so far) pointed at a NEW creative. Before this, Blot kept
 * crediting those results to the words it launched with, so after an edit it would judge
 * words that never ran. Here, a Meta ad whose creative id differs from its latest recorded
 * version gets a new version: an ad_creatives row with what Meta now shows, and a
 * meta_ad_versions row saying from when and who changed it.
 *
 * ONE PATH FOR EVERY CHANGE. Blot's own live edit (the Setup tab) and an edit made in Ads
 * Manager both land here, so both are recorded from what Meta actually holds — never from
 * what Blot believes it sent.
 *
 * Best-effort and never throws: a read that cannot record a version must still answer.
 */

import { extractCreativeDetails } from "@/services/meta/ads/transform";
import { loadCreativesById } from "@/lib/ads/cohortDraft/draftStore";

/**
 * @param {Object} supabase
 * @param {string} userId
 * @param {Array<{ id: string, creativeId?: string, creative?: Object, updatedTime?: string }>} liveAds
 *   Meta ads as read (transformAd shape: `creative` is extractCreativeDetails output)
 * @param {{ changedBy?: "ads_manager"|"blot", now?: string }} [opts]
 * @returns {Promise<{ recorded: string[] }>} the Meta ad ids that got a new version
 */
export async function syncAdVersions(supabase, userId, liveAds, { changedBy = "ads_manager", now = null } = {}) {
  const recorded = [];
  try {
    const live = (liveAds || []).filter((a) => a?.id && a?.creativeId);
    if (!supabase || !userId || !live.length) return { recorded };

    const ids = live.map((a) => String(a.id));
    const { data: versions, error } = await supabase.from("meta_ad_versions")
      .select("meta_ad_id, creative_id, meta_creative_id, meta_media_key, shown_from")
      .eq("user_id", userId).in("meta_ad_id", ids).order("shown_from", { ascending: true });
    if (error || !versions?.length) return { recorded };
    const latest = new Map();
    for (const v of versions) latest.set(v.meta_ad_id, v);

    const changed = live.filter((a) => {
      const v = latest.get(String(a.id));
      return v && v.meta_creative_id && v.meta_creative_id !== String(a.creativeId);
    });
    if (!changed.length) return { recorded };

    const previous = await loadCreativesById(supabase, userId, changed.map((a) => latest.get(String(a.id)).creative_id));
    const at = now || new Date().toISOString();
    for (const ad of changed) {
      const v = latest.get(String(ad.id));
      const prev = previous.get(v.creative_id);
      if (!prev) continue;
      const content = liveContent(ad.creative);
      const pictureChanged = Boolean(v.meta_media_key && content.media_key && v.meta_media_key !== content.media_key);
      const creativeId = await addVersion(supabase, userId, prev, versionBody(prev.body, content, { pictureChanged }), changedBy);
      if (!creativeId) continue;
      const { error: vErr } = await supabase.from("meta_ad_versions").insert({
        user_id: userId,
        meta_ad_id: String(ad.id),
        creative_id: creativeId,
        meta_creative_id: String(ad.creativeId),
        meta_media_key: content.media_key,
        // An Ads Manager edit dates from when Meta says the ad last changed; Blot's own, now.
        shown_from: changedBy === "ads_manager" ? (ad.updatedTime || at) : at,
        changed_by: changedBy,
      });
      if (vErr) {
        console.error("[syncAdVersions] version not recorded", { metaAdId: ad.id, error: vErr.message });
        continue;
      }
      recorded.push(String(ad.id));
    }
  } catch (err) {
    console.error("[syncAdVersions] failed:", err.message);
  }
  return { recorded };
}

/**
 * The new ad_creatives row. When `prev` is its slot's current version it is superseded and
 * the new one takes the slot; when it was already superseded (a creative launched into two ad
 * sets, edited on both) the new row is history only, so the slot keeps one current version.
 */
async function addVersion(supabase, userId, prev, body, changedBy) {
  const at = new Date().toISOString();
  let isCurrent = false;
  if (!prev.superseded_at) {
    // ⚠️ ASK THE TABLE, NOT THE COPY. `prev` was read before this loop, so a sibling Meta ad
    // of the same creative may have replaced it a moment ago. Only a supersede that actually
    // landed makes this version the slot's current one.
    const { data, error } = await supabase.from("ad_creatives").update({ superseded_at: at })
      .eq("id", prev.id).eq("user_id", userId).is("superseded_at", null).select("id");
    if (error) {
      console.error("[syncAdVersions] could not supersede", { id: prev.id, error: error.message });
      return null;
    }
    isCurrent = (data || []).length > 0;
  }
  const { data, error } = await supabase.from("ad_creatives").insert({
    user_id: userId,
    plan_id: prev.plan_id,
    campaign_id: prev.campaign_id,
    ad_index: prev.ad_index,
    body,
    origin: changedBy === "ads_manager" ? "ads_manager" : "blot",
    replaces_creative_id: prev.id,
    superseded_at: isCurrent ? null : at,
  }).select("id").single();
  if (error) {
    console.error("[syncAdVersions] version row not written", { replaces: prev.id, error: error.message });
    // Put the slot back so the plan is never left without a current version.
    if (isCurrent) await supabase.from("ad_creatives").update({ superseded_at: null }).eq("id", prev.id).eq("user_id", userId);
    return null;
  }
  return data.id;
}

/**
 * What a Meta creative shows, every wording included. Blot ships several bodies and titles
 * per ad and Meta rotates them, so the first one alone would not be the ad. Pure.
 *
 * @param {Object} details — extractCreativeDetails output, or a raw Meta creative
 */
export function liveContent(details) {
  const d = details && (details.objectStorySpec !== undefined || details.callToActionDisplay !== undefined)
    ? details
    : extractCreativeDetails(details) || {};
  const afs = d.assetFeedSpec || {};
  const texts = (list, single) => {
    const all = (Array.isArray(list) ? list : []).map((t) => (typeof t === "string" ? t : t?.text)).filter(Boolean);
    return all.length ? all : (single ? [single] : []);
  };
  const spec = d.objectStorySpec || {};
  return {
    headlines: texts(afs.titles, d.headline || d.title),
    primary_texts: texts(afs.bodies, d.body),
    descriptions: texts(afs.descriptions, d.description),
    cta: d.callToAction || null,
    link: d.linkUrl || null,
    image_url: d.imageUrl || null,
    media_key: d.imageHash || afs.images?.[0]?.hash || spec.link_data?.image_hash || d.videoId || null,
  };
}

/**
 * The previous version with what Meta now shows put over it. The angle (the bet) carries
 * over: the content changed, and the record keeps what it was built to test. A swapped
 * picture drops the draft's asset, since Blot did not make the new one. Pure.
 */
export function versionBody(prevBody, content, { pictureChanged = false } = {}) {
  const b = prevBody || {};
  const asTexts = (arr) => arr.map((text) => ({ text }));
  return {
    ...b,
    copy: {
      ...(b.copy || {}),
      ...(content.headlines.length ? { headlines: asTexts(content.headlines) } : {}),
      ...(content.primary_texts.length ? { primary_texts: asTexts(content.primary_texts) } : {}),
      ...(content.descriptions.length ? { descriptions: asTexts(content.descriptions) } : {}),
    },
    ...(content.cta ? { cta: content.cta } : {}),
    ...(content.link ? { landing_url: content.link } : {}),
    ...(pictureChanged ? { asset_id: null, asset_variants: null, live_image_url: content.image_url } : {}),
  };
}
