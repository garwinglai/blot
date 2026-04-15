/**
 * Import Meta campaigns into the local campaigns table.
 * Fetches basic campaign data (no insights), inserts missing ones with real names.
 * Called on Meta connect, on-demand refresh, and daily cron.
 */

import { createMetaClient } from "@/services/integrations/meta";

const BASIC_FIELDS = "id,name,effective_status,objective";

const STATUS_MAP = {
  ACTIVE: "live",
  PAUSED: "paused",
  DELETED: "completed",
  ARCHIVED: "completed",
};

export async function syncMetaCampaignsToDb(supabase, userId, accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  const response = await client.request(`/${adAccountId}/campaigns`, {
    params: { fields: BASIC_FIELDS, limit: 100 },
  });

  const metaCampaigns = response.data || [];
  if (metaCampaigns.length === 0) return [];

  const metaIds = metaCampaigns.map((c) => c.id);
  const { data: existing } = await supabase
    .from("campaigns")
    .select("meta_campaign_id")
    .eq("user_id", userId)
    .in("meta_campaign_id", metaIds);

  const knownIds = new Set((existing || []).map((c) => c.meta_campaign_id));
  const newRows = metaCampaigns
    .filter((c) => !knownIds.has(c.id))
    .map((c) => ({
      user_id: userId,
      name: c.name,
      status: STATUS_MAP[c.effective_status] || "imported",
      source: "imported",
      meta_campaign_id: c.id,
    }));

  if (newRows.length === 0) return [];

  const { data: inserted, error } = await supabase
    .from("campaigns")
    .insert(newRows)
    .select("id, name, meta_campaign_id");

  if (error) console.error("[syncMetaCampaigns]", error.message);
  return inserted || [];
}
