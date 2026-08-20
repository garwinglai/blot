/**
 * Import Meta campaigns into the local campaigns table and sync statuses.
 * Fetches basic campaign data (no insights), inserts missing ones with real names,
 * and updates statuses of existing campaigns that diverged from Meta.
 * Called on Meta connect, on-demand refresh, and daily cron.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { CAMPAIGN_STATUSES_WITH_ARCHIVED } from "../statusFilters";

const BASIC_FIELDS = "id,name,effective_status,objective,daily_budget,lifetime_budget";

const STATUS_MAP = {
  ACTIVE: "live",
  PAUSED: "paused",
  DELETED: "completed",
  ARCHIVED: "completed",
  IN_PROCESS: "draft",
  WITH_ISSUES: "live",
  PENDING_REVIEW: "draft",
  DISAPPROVED: "paused",
  PREAPPROVED: "draft",
  PENDING_BILLING_INFO: "paused",
  CAMPAIGN_PAUSED: "paused",
  ADSET_PAUSED: "paused",
};

/**
 * @returns {{ imported: object[], statusChanges: { campaignId: string, name: string, oldStatus: string, newStatus: string }[] }}
 */
export async function syncMetaCampaignsToDb(supabase, userId, accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  // The ONE pull that looks at archived campaigns, and it renders nothing. Archiving a
  // campaign in Ads Manager would otherwise drop it off this list, leaving our own row
  // reading "live" forever — the sync can only correct a status it can still see. It
  // reads them to mark them "completed", which is what keeps them out of every list.
  const response = await client.request(`/${adAccountId}/campaigns`, {
    params: {
      fields: BASIC_FIELDS,
      limit: 100,
      effective_status: JSON.stringify(CAMPAIGN_STATUSES_WITH_ARCHIVED),
    },
  });

  const metaCampaigns = response.data || [];
  if (metaCampaigns.length === 0) return { imported: [], statusChanges: [], budgets: new Map() };

  // Live campaign budgets, keyed by Meta id — CBO campaigns carry a daily_budget
  // here; ABO campaigns keep budget on their ad sets, so daily_budget is null and
  // budget-drift for them is handled at the ad-set grain (not yet). Meta returns
  // budgets as minor-unit (cent) strings.
  const budgets = new Map(
    metaCampaigns.map((c) => [c.id, {
      daily_budget_cents: c.daily_budget != null ? parseInt(c.daily_budget, 10) : null,
      lifetime_budget_cents: c.lifetime_budget != null ? parseInt(c.lifetime_budget, 10) : null,
    }]),
  );

  const metaIds = metaCampaigns.map((c) => c.id);
  const { data: existing } = await supabase
    .from("campaigns")
    .select("id, name, status, meta_campaign_id, source, went_live_at")
    .eq("user_id", userId)
    .in("meta_campaign_id", metaIds);

  const existingByMetaId = new Map((existing || []).map((c) => [c.meta_campaign_id, c]));

  // --- Import new campaigns ---
  /**
   * ⚠️ NEVER IMPORT AN ARCHIVED CAMPAIGN WE HAVE NOT SEEN BEFORE. The fetch asks
   * for archived ones on purpose — a campaign archived on Meta must still be
   * able to correct a DB row that says "live" — but a row we have no record of
   * is a campaign that is over, and importing it puts a dead campaign in the
   * owner's list as if it were theirs to manage.
   *
   * It bites hardest right after `scripts/reset-push.mjs`: that clears the Meta
   * id so the plan can be pushed again, the campaign stays archived on Meta, and
   * the next sync no longer recognises it. Five of those appeared in one run.
   */
  const newRows = metaCampaigns
    .filter((c) => !existingByMetaId.has(c.id) && c.effective_status !== "ARCHIVED")
    .map((c) => ({
      user_id: userId,
      name: c.name,
      status: STATUS_MAP[c.effective_status] || "imported",
      source: "imported",
      meta_campaign_id: c.id,
    }));

  let imported = [];
  if (newRows.length > 0) {
    const { data, error } = await supabase
      .from("campaigns")
      .insert(newRows)
      .select("id, name, meta_campaign_id");
    if (error) console.error("[syncMetaCampaigns] import error:", error.message);
    imported = data || [];
  }

  // --- Sync statuses of existing campaigns ---
  const statusChanges = [];

  for (const metaCampaign of metaCampaigns) {
    const dbRow = existingByMetaId.get(metaCampaign.id);
    if (!dbRow) continue;

    const metaStatus = STATUS_MAP[metaCampaign.effective_status];
    if (!metaStatus) continue;

    // The "In Meta drafts" vs "Paused" distinction is DERIVED at display time
    // from went_live_at (the status column is a fixed vocabulary that has no
    // draft state). Here we just keep status in sync with Meta and stamp
    // went_live_at the first time we observe the campaign live (incl. activated
    // directly in Meta) so a later pause reads as "Paused", not "In Meta drafts".
    const patch = {};
    if (metaStatus !== dbRow.status) patch.status = metaStatus;
    if (metaStatus === "live" && !dbRow.went_live_at) {
      patch.went_live_at = new Date().toISOString();
    }
    if (Object.keys(patch).length === 0) continue;

    const { error } = await supabase
      .from("campaigns")
      .update(patch)
      .eq("id", dbRow.id);

    if (error) {
      console.error(`[syncMetaCampaigns] status update failed for ${dbRow.id}:`, error.message);
      continue;
    }

    if (patch.status) {
      statusChanges.push({
        campaignId: dbRow.id,
        name: dbRow.name || metaCampaign.name,
        oldStatus: dbRow.status,
        newStatus: metaStatus,
      });
    }
  }

  return { imported, statusChanges, budgets };
}
