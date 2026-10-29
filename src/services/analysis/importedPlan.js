/**
 * The plan row for a campaign built outside Blot: an empty container for Blot's own memory.
 *
 * Blot keeps its running thread (living_state), its budget moves (scaling_history) and the link
 * its learnings hang off on the campaign's plan. A campaign made in Ads Manager has none, so the
 * first analysis makes one here, from what Meta says the campaign is.
 *
 * ⚠️ NOTHING IN IT IS INVENTED. The plan this replaced back-cast a goal, a "break-even" and a
 * forecast from what the campaign already cost, plus a store-wide AOV, and every one of them was
 * later read as real: as the bar in Blot's watch list, as a forecast miss in product learnings, as
 * the price of a sale. No goal is an honest state the read already handles ("nobody wrote down
 * what this campaign was for"), so it stays empty until the owner gives one.
 *
 * ⚠️ STATUS IS "pushed" BECAUSE THE CAMPAIGN IS LIVE ON META. A "draft" plan is a chat artifact:
 * clearing chat history deletes every draft, which used to wipe Blot's memory of these campaigns.
 */

export const IMPORTED_PLAN_SOURCE = "meta_inferred";

/** True for a plan Blot made to hold its memory of an outside campaign, old rows included. */
export const isImportedPlan = (planData) => planData?.source === IMPORTED_PLAN_SOURCE;

// The flight the owner set on Meta, when they set an end date. Open-ended campaigns have none.
function flightDays(start, end) {
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
  return Number.isFinite(days) && days > 0 ? days : null;
}

export function importedPlanData(campaignDetail, metaCampaignId, now = new Date()) {
  const cd = campaignDetail || {};
  const start = cd.startTime || null;
  const end = cd.endTime || cd.stopTime || null;
  return {
    source: IMPORTED_PLAN_SOURCE,
    campaign_name: cd.name || null,
    meta_campaign_id: metaCampaignId,
    objective: cd.objective || null,
    schedule: { start_date: start, end_date: end, duration_days: start && end ? flightDays(start, end) : null },
    living_state: null,
    built_at: now.toISOString(),
    built_by: "imported_campaign_v1",
  };
}

/**
 * Create the container, or return null when there is nothing to attach it to. A failure is
 * logged and swallowed: the read goes on without memory rather than not at all.
 */
export async function createImportedPlan(adminClient, { userId, entityId, metaCampaignId, campaignDetail }) {
  if (!adminClient || !userId || !entityId || !metaCampaignId) return null;
  const { data, error } = await adminClient
    .from("campaign_plans")
    .insert({
      user_id: userId,
      campaign_id: metaCampaignId,
      campaign_entity_id: entityId,
      status: "pushed",
      source: IMPORTED_PLAN_SOURCE,
      plan_data: importedPlanData(campaignDetail, metaCampaignId),
    })
    .select("id, plan_data, version, audit_log")
    .single();
  if (error) {
    console.warn(`[importedPlan] could not create the plan for ${metaCampaignId}:`, error.message);
    return null;
  }
  return data;
}
