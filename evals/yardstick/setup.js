/**
 * Where a scenario's conversation starts: a plain chat, a thread pinned to the live campaign, or
 * the draft an earlier scenario built, opened the way the campaign page opens it.
 */
import { ACCOUNTS, productFor, liveCampaignFor } from "./accounts";
import { openConversation } from "./session";
import { drawnAssets } from "./build";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildAdProfile } from "@/lib/ads/creative/v2/adProfile";
import { renderClientBlock } from "@/lib/ads/campaignFlow/prompt/renderClientBlock";

/**
 * @returns {Promise<{ skip?: string, userId, cookie, conversationId, product, pageContext, plan, before }>}
 *   skip: why it cannot run (its draft was never built).
 */
export async function setUp({ scenario, base, admin, session, built }) {
  const { userId, cookie } = await session(ACCOUNTS[scenario.account].email);
  const product = await productFor(admin, userId, ACCOUNTS[scenario.account]);
  if (scenario.kind === "live") {
    const campaign = await liveCampaignFor(admin, userId);
    const conversationId = await openConversation(base, cookie, campaign.meta_campaign_id);
    return { userId, cookie, product, conversationId, pageContext: { panel: "campaigns", campaignId: campaign.meta_campaign_id }, campaign: { name: campaign.name, status: campaign.status || null } };
  }
  if (scenario.kind === "draft") {
    const plan = built.get(scenario.after);
    if (!plan?.campaign_entity_id) return { skip: `${scenario.after} built no draft` };
    const pageContext = {
      panel: "campaigns", campaignId: plan.campaign_entity_id, planId: plan.id,
      ...(scenario.adIndex != null && { active_ad_index: scenario.adIndex }),
    };
    const before = await drawnAssets(admin, userId, plan.id);
    return { userId, cookie, product, conversationId: await openConversation(base, cookie), pageContext, plan, before };
  }
  return { userId, cookie, product, conversationId: await openConversation(base, cookie), pageContext: null };
}

/** The first turn's body: an @-mention in the opener anchors the product, as the composer does. Pure. */
export function firstBody({ scenario, product, conversationId, pageContext }) {
  return {
    conversationId, content: scenario.opener,
    ...(scenario.opener.includes("@") && { mentions: { products: [product.id], assets: [] } }),
    ...(pageContext && { pageContext }),
  };
}

/**
 * The business's facts as the ad writer reads them, plus the economics saved on the account, so the
 * judge can check truth. ⚠️ The saved lifetime value was missing, and a true "$88.50 lifetime profit
 * on file" was graded as invented (step 5, 2026-10-31).
 */
export async function businessFacts(admin, userId, productId) {
  const brandKit = await buildBrandKit(admin, userId);
  const profile = await buildAdProfile({ supabase: admin, userId, brandKit, productId }).catch(() => null);
  const { data: econ } = await admin.from("business_economics").select("ltv_cents, profit_margin_percent, target_cpa_cents, break_even_cpa_cents").eq("user_id", userId).maybeSingle();
  const saved = Object.entries(econ || {}).filter(([, v]) => v != null).map(([k, v]) => `${k}: ${v}`);
  return [profile?.sections ? renderClientBlock(profile.sections) : null, saved.length ? `SAVED ON THE ACCOUNT (money in cents): ${saved.join(", ")}` : null].filter(Boolean).join("\n\n") || null;
}

/** The panel a scenario opens at this owner message (scenario.screens), resolved, or null. */
export async function screenFor({ scenario, turn, admin, userId }) {
  const want = scenario.screens?.[turn];
  if (!want) return null;
  if (want.campaign !== "live") return { panel: want.panel };
  const campaign = await liveCampaignFor(admin, userId);
  return { panel: want.panel, campaignId: campaign.meta_campaign_id };
}
