/**
 * Whether this account may point an agent at this campaign.
 *
 * ⚠️ ONE DEFINITION, BECAUSE TWO ROUTES ASK. Create and edit both have to answer it,
 * and the version that gets forgotten is whichever ships second — edit did, and for a
 * while accepted any campaign UUID at all, including another account's. The sweep
 * runs on the admin client, so such a row would have been analysed and the read
 * delivered to whoever owned the agent.
 *
 * Two conditions, and they fail differently on purpose:
 *   - not the caller's campaign → 404, the same answer as one that doesn't exist.
 *     Confirming that someone else's id is real is itself a small leak.
 *   - not live on Meta → 400 and the reason, since that one is the owner's to fix.
 */
export async function findWatchableCampaign(supabase, userId, entityId) {
  if (!entityId) return { ok: false, error: "Pick a campaign to watch.", status: 400 };

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id, name, status, meta_campaign_id")
    .eq("id", entityId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!campaign) {
    return { ok: false, error: "That campaign doesn't exist.", status: 404 };
  }
  if (campaign.status !== "live" || !campaign.meta_campaign_id) {
    return { ok: false, error: "Blot can only watch a campaign that's live on Meta.", status: 400 };
  }
  return { ok: true, campaign };
}
