/**
 * createCampaignDraft — the two rows every new campaign starts as.
 *
 * A campaign is TWO records: a `campaigns` entity (the durable identity the
 * whole app navigates by, the thing that later carries a meta_campaign_id) and
 * a `campaign_plans` row (the plan_data being edited). They have to be created
 * together or the app has a plan nothing can open, or a campaign with no plan.
 *
 * ⚠️ THIS USED TO BE INLINE IN proposePlanDocument, WHERE ONLY BLOT COULD REACH
 * IT. Hand-built campaigns need exactly the same pair, and a second copy of a
 * two-table insert is a guarantee that one of them eventually drifts — a column
 * added on one path and forgotten on the other is silent until something reads
 * it. One writer, both callers.
 *
 * Server-side only (takes an authed supabase client).
 */

import { retryDbWrite } from "@/lib/utils/retryDbWrite";

/**
 * @param {Object} args
 * @param {Object} args.supabase — authed client
 * @param {string} args.userId
 * @param {string} args.name — campaign name shown everywhere
 * @param {Object} args.planData — plan_data for the new plan row
 * @param {string} [args.conversationId] — the chat that authored it, if any
 * @param {string} [args.productId] — durable product link on the entity row
 * @param {string} [args.campaignRole]
 * @param {Object} [args.planColumns] — extra campaign_plans columns (v5 promotes
 *   a few plan_data fields to top-level for queryability)
 * @returns {Promise<{campaignId: string, planId: string} | {error: string}>}
 */
export async function createCampaignDraft({
  supabase,
  userId,
  name,
  planData,
  conversationId = null,
  productId = null,
  campaignRole = null,
  planColumns = {},
}) {
  const { data: campaign, error: campaignErr } = await supabase
    .from("campaigns")
    .insert({
      user_id: userId,
      name,
      status: "planning",
      source: "blot",
      ...(campaignRole ? { campaign_role: campaignRole } : {}),
      // Durable product linkage on the entity row. The learnings capture
      // (writeProductLearnings) falls back to this when plan_data carries no
      // product fields — without it, learnings land product_id null and the
      // product-scoped read-back never sees them.
      product_id: productId,
    })
    .select("id")
    .single();

  if (campaignErr) return { error: `Failed to create campaign: ${campaignErr.message}` };

  // The plan can be expensive to have built by the time we get here (the chat
  // path arrives with a fully-reasoned plan_data), so a dropped connection on
  // the final save must not throw that away. Retry transient failures.
  const { data: row, error } = await retryDbWrite(() =>
    supabase
      .from("campaign_plans")
      .insert({
        user_id: userId,
        conversation_id: conversationId,
        status: "draft",
        plan_data: planData,
        version: 1,
        current_phase: "learning",
        campaign_entity_id: campaign.id,
        campaign_entity_ids: [{ id: campaign.id, role: campaignRole }],
        ...planColumns,
      })
      .select("id")
      .single(),
  );

  if (error) {
    // The entity exists but has no plan — an orphan the drafts list would show
    // as an unopenable row. Roll it back rather than leaving that behind.
    await supabase.from("campaigns").delete().eq("id", campaign.id).eq("user_id", userId);
    return { error: `Failed to save plan: ${error.message}` };
  }

  return { campaignId: campaign.id, planId: row.id };
}
