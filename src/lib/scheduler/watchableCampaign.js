/**
 * Whether this account may point an agent at this campaign.
 *
 * ⚠️ ONE DEFINITION, BECAUSE TWO ROUTES ASK. Create and edit both have to answer it,
 * and the version that gets forgotten is whichever ships second — edit did, and for a
 * while accepted any campaign UUID at all, including another account's. The sweep
 * runs on the admin client, so such a row would have been analysed and the read
 * delivered to whoever owned the agent.
 *
 * ⚠️ "WATCHABLE" IS NOT "LIVE", AND CONFLATING THEM MADE THE FEATURE UNREACHABLE.
 * This used to refuse anything that was not already live on Meta. Once Blot began
 * creating an agent with every plan, that rule was refusing the exact campaigns the
 * product now schedules — a brand-new draft — so the auto-create had to bypass this
 * file, and every MANUAL path (the plan footer's set-up, Settings > Auto Agent) was a
 * dead end that answered "Blot can only watch a campaign that's live on Meta" for
 * every campaign in the database. Deleting an agent on a draft became one-way.
 *
 * The honest rule is about whether a campaign can EVER be read again, not whether it
 * can be read today. A draft will be live soon and its agent simply waits; a finished
 * or archived campaign never will, so an agent on one would promise a report that can
 * never arrive. So this answers two things now: may you schedule it, and is it live
 * YET — the caller creates an active agent for a live campaign and a paused one for a
 * campaign that has not got there, which is the same state `createDefaultAgent`
 * writes and the same one `resumeAutoPaused` switches on at go-live.
 *
 * Three ways to fail, and they differ on purpose:
 *   - not the caller's campaign → 404, the same answer as one that doesn't exist.
 *     Confirming that someone else's id is real is itself a small leak.
 *   - finished or archived → 400 and the reason, since nothing can watch it again.
 *   - no id at all → 400.
 */

/**
 * Statuses a campaign never comes back from. Everything else in the `campaigns_status_check`
 * vocabulary (planning, draft, approved, ready, live, paused, imported) either is live or can
 * become live, so an agent on it is waiting rather than stranded.
 */
export const TERMINAL_CAMPAIGN_STATUSES = Object.freeze(["completed", "archived"]);

/**
 * @returns {{ok: false, error: string, status: number} | {ok: true, campaign: Object, live: boolean}}
 *   `live` is the caller's cue: true → the agent runs from its next occurrence, false → create
 *   it paused and let go-live start it.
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
  if (TERMINAL_CAMPAIGN_STATUSES.includes(campaign.status)) {
    return { ok: false, error: "That campaign has finished, so there's nothing left to watch.", status: 400 };
  }

  // ⚠️ THE META ID IS PART OF BEING LIVE, NOT A SEPARATE CHECK. A campaign marked live with no
  // `meta_campaign_id` has nothing for the run to read, and treating it as live would produce an
  // agent that fires and fails every morning instead of one that waits.
  return { ok: true, campaign, live: campaign.status === "live" && !!campaign.meta_campaign_id };
}
