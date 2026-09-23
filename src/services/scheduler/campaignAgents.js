/**
 * Keep an owner's agents in step with the campaign they watch.
 *
 * ⚠️ AN AGENT ON A PAUSED CAMPAIGN USED TO KEEP PROMISING A REPORT. `runSchedule`
 * asks Meta before it spends, so a dead campaign was never analysed and nothing was
 * ever charged — but the Auto Agent row went on saying "Next report Oct 1" until that
 * morning arrived and the run switched it off. A day of that on a daily agent is
 * untidy; a month of it on a monthly agent is the product lying.
 *
 * ⚠️ `paused_reason` IS THE MARKER, and that is load-bearing rather than incidental.
 * Turning a campaign back on must restore only the agents Blot stopped — an agent the
 * owner paused themselves carries a null reason and stays off, because resuming a
 * campaign is not a request to undo their decision.
 *
 * Both halves are best-effort. Pausing a campaign must succeed even if its agents
 * cannot be updated, so every caller treats a failure here as a warning.
 */

import { nextRunAt } from "@/lib/scheduler/nextRunAt";
import { pauseSchedule } from "./pauseSchedule";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

/**
 * @param {object} client - supabase client already scoped to this user (RLS or admin)
 * @param {object} args
 * @param {string} args.userId
 * @param {string} args.campaignEntityId - the campaigns row UUID
 * @param {string} args.status           - the campaign's new status
 * @param {string|null} [args.campaignName]
 * @param {string|null} [args.metaCampaignId]
 * @returns {Promise<{ paused: number, resumed: number }>}
 */
export async function syncAgentsToCampaignStatus(client, { userId, campaignEntityId, status, campaignName = null, metaCampaignId = null }) {
  if (!userId || !campaignEntityId) return { paused: 0, resumed: 0 };
  try {
    return status === "live"
      ? { paused: 0, resumed: await resumeAutoPaused(client, userId, campaignEntityId) }
      : { paused: await pauseActive(client, userId, campaignEntityId, campaignName, metaCampaignId), resumed: 0 };
  } catch (err) {
    console.warn("[scheduler] agent sync failed:", err?.message);
    return { paused: 0, resumed: 0 };
  }
}

/**
 * Stop every agent still running on this campaign.
 *
 * Filtering on `is_active` is what makes this safe to call twice: an agent the 7am run
 * already paused is not paused again, so the owner gets one notification and not one
 * per surface that happens to notice.
 *
 * ⚠️ A CAMPAIGN THAT ACTUALLY RAN IS NOT PAUSED HERE. It is armed for one last read instead,
 * and `runSchedule` pauses it once that read is done. Stopping the agent the instant the
 * campaign stops threw away the lesson at the exact moment it became available: a campaign's
 * final economics are written into product_learnings from a READ, and the read needs live Meta
 * data, so an agent switched off first means a finished campaign teaches the next plan nothing.
 *
 * A campaign that never reached Meta has nothing to read and is paused as before.
 */
async function pauseActive(client, userId, campaignEntityId, campaignName, metaCampaignId) {
  const { data: rows } = await client
    .from("campaign_schedules")
    .select("id, user_id, name, campaign_entity_id")
    .eq("user_id", userId)
    .eq("campaign_entity_id", campaignEntityId)
    .eq("is_active", true);
  if (!rows?.length) return 0;

  for (const row of rows) {
    if (metaCampaignId) {
      /**
       * ⚠️ DUE NOW, AND STILL ACTIVE. The sweep only claims active rows, so a paused agent can
       * never take the final read. `next_run_at` in the past is what brings the next sweep to
       * it, within five minutes rather than at tomorrow's hour, because the owner is looking at
       * a campaign they just stopped.
       *
       * No notification: nothing has been switched off yet. The one that goes out is
       * `pauseSchedule`'s, after the read.
       */
      await client
        .from("campaign_schedules")
        .update({ next_run_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("user_id", userId);
      continue;
    }
    // pauseSchedule reads meta_campaign_id off the row to point the notification at
    // the campaign; the select above does not carry it, so hand it over.
    await pauseSchedule(client, { ...row, meta_campaign_id: metaCampaignId }, AUTO_PAUSED_REASON, campaignName);
  }
  return rows.length;
}

/**
 * Restart the agents Blot stopped for this campaign, and only those.
 *
 * ⚠️ `next_run_at` IS RECOMPUTED FROM NOW. The paused row's was cleared on purpose —
 * restoring an old instant would make the agent fire the moment it comes back, with a
 * report for a morning that has already gone.
 */
async function resumeAutoPaused(client, userId, campaignEntityId) {
  const { data: rows } = await client
    .from("campaign_schedules")
    .select("id, cadence, weekday, day_of_month, hour, minute, timezone")
    .eq("user_id", userId)
    .eq("campaign_entity_id", campaignEntityId)
    .eq("is_active", false)
    .eq("paused_reason", AUTO_PAUSED_REASON);
  if (!rows?.length) return 0;

  let resumed = 0;
  for (const row of rows) {
    const next = nextRunAt({
      cadence: row.cadence,
      weekday: row.weekday,
      dayOfMonth: row.day_of_month,
      hour: row.hour,
      minute: row.minute,
      timezone: row.timezone,
    });
    // A cadence that can no longer be resolved (a timezone the runtime stopped
    // recognising) stays paused rather than coming back with no next run, which would
    // read as active and never fire.
    if (!next) continue;
    const { error } = await client
      .from("campaign_schedules")
      .update({
        is_active: true,
        paused_reason: null,
        next_run_at: next.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .eq("user_id", userId);
    if (!error) resumed += 1;
  }
  return resumed;
}
