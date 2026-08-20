/**
 * Find a campaign's plan from whatever id the caller happens to hold.
 *
 * Surfaces reach a campaign by two different ids and neither is wrong: the Plan
 * panel and drafts carry the Blot UUID, while the live campaign page only has
 * what Meta gave it. Both have to resolve to the same plan row.
 *
 * ⚠️ THE META PATH USED TO MATCH ON A COLUMN NOTHING EVER WROTE. It filtered
 * campaign_plans.campaign_id, which the push route does not set — across the
 * whole table that column is null on every row, including every pushed plan. So
 * a lookup by Meta id could not return a plan, ever, for anybody.
 *
 * And it failed as `{ plan: null }`, which is a perfectly ordinary answer for a
 * Meta-imported campaign that genuinely has no plan. Nothing errored and nothing
 * logged: the campaign page's Plan tab, its creatives and ad sets tabs, and the
 * "View plan" button in its footer (which hides itself when there is no plan to
 * open) all just quietly showed nothing, on every campaign Blot ever built.
 *
 * A plan is bound to a campaign through campaigns.id, so the Meta id resolves
 * through the campaigns row. campaign_id is still tried first so that any row
 * carrying a direct link is answered in one query instead of two.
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
