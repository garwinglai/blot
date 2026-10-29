/**
 * Find a campaign's plan from whatever id the caller happens to hold.
 *
 * Surfaces reach a campaign by two different ids: the Plan panel and drafts
 * carry the Blot UUID (campaign_entity_id), while the live campaign page only
 * has the Meta campaign id. campaign_plans.campaign_id isn't always set, so a
 * Meta id that misses there falls back through the campaigns row's
 * meta_campaign_id, which is always bound to campaigns.id (= campaign_entity_id).
 * `{ plan: null }` is a normal answer for a campaign Blot has never analyzed.
 *
 * The one rule for which plan is a campaign's: the newest row. The analysis, the learnings step
 * and the execute route all read it this way, so they can never disagree on which row holds
 * Blot's memory of a campaign.
 *
 * @returns {Promise<{ plan: object|null }>}
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function planWhere(supabase, userId, field, value) {
  if (!value) return null;
  const { data, error } = await supabase
    .from("campaign_plans")
    .select("*")
    .eq("user_id", userId)
    .eq(field, value)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function findCampaignPlan(supabase, userId, id) {
  if (!id) return { plan: null };

  if (UUID_RE.test(id)) {
    return { plan: await planWhere(supabase, userId, "campaign_entity_id", id) };
  }

  const direct = await planWhere(supabase, userId, "campaign_id", id);
  if (direct) return { plan: direct };

  const { data: campaignRow, error } = await supabase
    .from("campaigns")
    .select("id")
    .eq("user_id", userId)
    .eq("meta_campaign_id", id)
    .maybeSingle();
  if (error) throw error;

  return { plan: await planWhere(supabase, userId, "campaign_entity_id", campaignRow?.id) };
}
