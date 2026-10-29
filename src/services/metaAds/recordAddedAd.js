/**
 * Record an ad Blot added to a live campaign from chat (add_creative /
 * add_adset_with_creative): its content as its own ad_creatives row, the Meta ad in
 * meta_ads (source 'chat_add'), and its first version.
 *
 * Its content lives under the CAMPAIGN, not the plan's drafts: it was never drafted (no
 * library picture, built in one chat step), and a plan's drafts are what the Creatives tab
 * builds from, where it would show as an unfinished box. Its meta_ads row still names the
 * plan, so the analyzer knows Blot made it. It takes the campaign's next free ad number; if
 * another add took it first, it takes the next.
 *
 * The angle and hook come from propose_creative (Blot names them when it commits), so the
 * record carries what the ad was betting, not just its pixels.
 *
 * Best-effort: the ad is already live on Meta, so a record that fails is logged and the
 * action still reports success.
 */

import { isAdIndexTaken } from "@/lib/ads/cohortDraft/draftSave";

/**
 * @param {Object} p
 * @param {Object} p.supabase
 * @param {string} p.userId
 * @param {{ adId: string, adSetId?: string, creativeId?: string }} p.result — the Meta write
 * @param {Object} p.actionParams — the approved card's params
 * @param {string|null} p.parentMetaCampaignId
 * @returns {Promise<{ recorded: boolean, reason?: string }>}
 */
export async function recordAddedAd({ supabase, userId, result, actionParams, parentMetaCampaignId }) {
  if (!result?.adId || !parentMetaCampaignId) return { recorded: false, reason: "no_ad_or_campaign" };
  const { data: campaign } = await supabase.from("campaigns").select("id")
    .eq("user_id", userId).eq("meta_campaign_id", String(parentMetaCampaignId)).maybeSingle();
  if (!campaign) return { recorded: false, reason: "campaign_not_tracked" };
  const { data: plan } = await supabase.from("campaign_plans").select("id")
    .eq("user_id", userId).eq("campaign_entity_id", campaign.id)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const home = { plan_id: null, campaign_id: campaign.id };

  let creativeRow = null;
  for (let attempt = 0; attempt < 3 && !creativeRow; attempt++) {
    const adIndex = await nextAdIndex(supabase, userId, home);
    const { data, error } = await supabase.from("ad_creatives")
      .insert({ user_id: userId, ...home, ad_index: adIndex, body: addedAdBody(actionParams, adIndex) })
      .select("id, ad_index").single();
    if (!error) creativeRow = data;
    else if (!isAdIndexTaken(error) || attempt === 2) return { recorded: false, reason: error.message };
  }

  const p = actionParams || {};
  const launchedAt = new Date().toISOString();
  const { error: adErr } = await supabase.from("meta_ads").insert({
    user_id: userId,
    campaign_id: campaign.id,
    plan_id: plan?.id || null,
    // No plan slot: the content is joined through its version, never by number.
    ad_index: null,
    meta_ad_id: String(result.adId),
    meta_adset_id: result.adSetId ? String(result.adSetId) : null,
    meta_creative_id: result.creativeId ? String(result.creativeId) : null,
    name: p.name || p.headline || null,
    source: "chat_add",
    strategy: { angle_label: p.angle || null, buyer_reason: p.reason || null, ad_index: creativeRow.ad_index },
    launched_at: launchedAt,
  });
  if (adErr) return { recorded: false, reason: adErr.message };
  const { error: vErr } = await supabase.from("meta_ad_versions").insert({
    user_id: userId,
    meta_ad_id: String(result.adId),
    creative_id: creativeRow.id,
    meta_creative_id: result.creativeId ? String(result.creativeId) : null,
    shown_from: launchedAt,
    changed_by: "blot",
  });
  if (vErr) return { recorded: false, reason: vErr.message };
  return { recorded: true };
}

/** The ad as a creative body, in the same shape a plan's drafted ads use. Pure. */
export function addedAdBody(params, adIndex) {
  const p = params || {};
  const text = (t) => (typeof t === "string" && t.trim() ? [{ text: t.trim() }] : []);
  const isCarousel = p.media_type === "carousel" && Array.isArray(p.cards);
  return {
    ad_index: adIndex,
    angle: p.angle ? { label: p.angle, hook: p.hook || null } : null,
    copy: { headlines: text(p.headline), primary_texts: text(p.message), descriptions: text(p.description) },
    cta: p.cta_type || null,
    landing_url: p.link || null,
    media_type: p.media_type || "image",
    cards: isCarousel ? p.cards.map((c) => ({ headline: c.headline || null, description: c.description || null, link: c.link || null, live_image_url: c.image_url || null })) : null,
    live_image_url: isCarousel ? p.cards[0]?.image_url || null : p.image_url || p.thumbnail_url || null,
    ...(p.media_type === "video" && p.video_url ? { live_video_url: p.video_url } : {}),
    added_from_chat: true,
    status: "complete",
  };
}

async function nextAdIndex(supabase, userId, home) {
  const { data } = await supabase.from("ad_creatives").select("ad_index").eq("user_id", userId)
    .is("superseded_at", null).eq("campaign_id", home.campaign_id).is("plan_id", null)
    .order("ad_index", { ascending: false }).limit(1);
  return (data?.[0]?.ad_index ?? -1) + 1;
}
