/**
 * Switch on the agents whose campaigns went live while nobody was looking.
 *
 * ⚠️ THIS EXISTS BECAUSE GO-LIVE WAS ONLY EVER NOTICED BY A BROWSER TAB. An agent is armed by
 * `syncAgentsToCampaignStatus`, and its only callers were Blot's own status route and the
 * campaigns list read. Take a campaign live in Ads Manager instead and nothing knew until the
 * owner next opened the app, which is precisely the person a morning report exists to spare. A
 * push lands PAUSED by design (Meta's AI-media box has no Marketing API field, so it is ticked
 * by hand first), so going live outside Blot is a normal path, not an edge case.
 *
 * ⚠️ ONE GRAPH CALL PER OWNER, NOT PER CAMPAIGN. `refreshMetaStatuses` already reads a whole ad
 * account in one request, so an owner with nine waiting campaigns costs the same as an owner
 * with one. Do not "optimise" this into a per-campaign lookup.
 *
 * ⚠️ NOTHING HERE MAY THROW PAST THE SWEEP. It runs before the reports are claimed, and a
 * failure to arm somebody must never cost everyone else their morning.
 */

import { refreshMetaStatuses } from "@/services/meta/campaigns/refreshStatuses";
import { recordMetaDrift } from "@/services/meta/campaigns/recordMetaDrift";
import { syncAgentsToCampaignStatus } from "./campaignAgents";
import { pauseSchedule } from "./pauseSchedule";
import { nudgeWaitingAgent } from "./launchNudge";
import { sendAgentExpiredEmail } from "@/services/email/agentExpired";
import { hasExpired, isDueForCheck } from "@/lib/scheduler/waitingAgents";
import { AUTO_PAUSED_REASON, NEVER_LAUNCHED_REASON, MAX_WAIT_DAYS } from "@/lib/scheduler/agentDefaults";

/** A ceiling on one tick's calls, so a bad morning is slow rather than rate-limited. */
const MAX_OWNERS_PER_SWEEP = 25;

/**
 * @param {object} admin - service-role client
 * @param {{ now?: Date, maxOwners?: number }} [opts]
 * @returns {Promise<{ checked: number, armed: number, expired: number, nudged: number }>}
 */
export async function armWaitingAgents(admin, { now = new Date(), maxOwners = MAX_OWNERS_PER_SWEEP } = {}) {
  const tally = { checked: 0, armed: 0, expired: 0, nudged: 0 };

  const { data: rows, error } = await admin
    .from("campaign_schedules")
    .select("*, campaigns!campaign_entity_id (id, name, status, meta_campaign_id, pushed_at)")
    .eq("is_active", false)
    .eq("paused_reason", AUTO_PAUSED_REASON);
  if (error || !rows?.length) return tally;

  /**
   * ⚠️ ONLY CAMPAIGNS THAT REACHED META, AND ONLY NEAR THEIR OWN WINDOW.
   *
   * A campaign with no `meta_campaign_id` cannot be taken live in Ads Manager, so polling for it
   * would be asking a question that has no answer. It is also why such an agent never expires:
   * it costs nothing to leave waiting, and telling someone Blot gave up on a plan they never
   * pushed is noise about a thing they did not do.
   */
  const waiting = rows.filter((r) => r.campaigns?.meta_campaign_id && isDueForCheck(r, now));
  if (!waiting.length) return tally;

  const expired = waiting.filter((r) => hasExpired(r, r.campaigns, now));
  const live = waiting.filter((r) => !expired.includes(r));

  for (const row of expired) {
    try {
      await expire(admin, row);
      tally.expired += 1;
    } catch (err) {
      console.warn("[scheduler] expiring agent failed:", err?.message);
    }
  }

  // Deduped: one owner, one call, however many campaigns are waiting on it.
  const owners = [...new Set(live.map((r) => r.user_id))].slice(0, maxOwners);
  for (const userId of owners) {
    try {
      const { changes } = await refreshMetaStatuses(admin, userId);
      tally.checked += 1;

      // The same entries the campaigns list writes. A go-live noticed here is still a change
      // made in Ads Manager, and the history should not depend on which surface saw it. Drift
      // genuinely is an event, so this half stays keyed on `changes`.
      for (const c of changes || []) await recordMetaDrift(admin, { userId, change: c });

      const mine = live.filter((r) => r.user_id === userId);
      const { armed, notLive } = await armFromCurrentState(admin, userId, mine.map((r) => r.campaigns.id));
      tally.armed += armed;

      // Only after a fresh read, so nobody is told to launch a campaign they launched last night.
      for (const row of mine.filter((r) => notLive.has(r.campaigns.id))) {
        if (await nudgeWaitingAgent(admin, row, now).catch(() => false)) tally.nudged += 1;
      }
    } catch (err) {
      console.warn(`[scheduler] arm check failed for ${userId}:`, err?.message);
    }
  }

  return tally;
}

/**
 * Arm every waiting agent whose campaign is live RIGHT NOW.
 *
 * ⚠️ THE CAMPAIGN'S STATE, NOT A REPORTED CHANGE, AND THAT DISTINCTION IS THE WHOLE RELIABILITY
 * OF THIS FEATURE. `refreshMetaStatuses` returns only campaigns whose status MOVED on that read,
 * so keying off it means an agent is armed exactly once, at the instant the transition is seen.
 * Miss that instant and nothing ever tries again: the status is already correct, so no future
 * read reports a change, and `resumeAutoPaused` has no other caller.
 *
 * It is not a hypothetical instant to miss. `syncAgentsToCampaignStatus` is best-effort by
 * contract — every caller treats a failure as a warning, because stopping a campaign must not
 * fail when its agents cannot be updated. So one swallowed error during go-live leaves the
 * campaign live and its agent parked for ever, with every surface saying "starts when you
 * launch" about a campaign that is running.
 *
 * Reading the state instead makes the sweep self-healing: whatever went wrong and whenever,
 * the next morning's check puts it right. `resumeAutoPaused` only touches rows that are off and
 * carrying the marker, so calling it on an already-armed agent does nothing.
 */
async function armFromCurrentState(admin, userId, entityIds) {
  const notLive = new Set();
  if (!entityIds.length) return { armed: 0, notLive };

  const { data: campaigns } = await admin
    .from("campaigns")
    .select("id, name, status, meta_campaign_id")
    .eq("user_id", userId)
    .in("id", entityIds);

  let armed = 0;
  for (const c of campaigns || []) {
    if (c.status !== "live") {
      notLive.add(c.id);
      continue;
    }
    const { resumed } = await syncAgentsToCampaignStatus(admin, {
      userId,
      campaignEntityId: c.id,
      status: "live",
      campaignName: c.name,
      metaCampaignId: c.meta_campaign_id,
    });
    armed += resumed;
  }
  return { armed, notLive };
}

/**
 * Stop waiting on one agent, and say so on both channels the owner allows.
 *
 * ⚠️ THE IN-APP NOTIFICATION IS NOT OPTIONAL AND THE EMAIL IS. `pauseSchedule` always posts,
 * per its own rule that a schedule which stops silently is worse than one that never existed;
 * `notify_email` is the switch the owner is offered, and it is honoured here.
 */
async function expire(admin, row) {
  const campaign = row.campaigns;
  // pauseSchedule reads meta_campaign_id off the row to point the notification at the campaign,
  // and the joined select carries it one level down.
  const { paused, error } = await pauseSchedule(
    admin,
    { ...row, meta_campaign_id: campaign.meta_campaign_id },
    NEVER_LAUNCHED_REASON,
    campaign.name,
  );
  // The row is unchanged, so the next tick finds it again. Emailing now would repeat every tick.
  if (!paused) throw new Error(error || "pause not saved");

  if (!row.notify_email) return;
  const { data: authUser } = await admin.auth.admin.getUserById(row.user_id);
  const email = authUser?.user?.email || null;
  if (!email) return;
  await sendAgentExpiredEmail({
    to: email,
    scheduleName: row.name,
    campaignName: campaign.name || "your campaign",
    campaignEntityId: campaign.id,
    days: MAX_WAIT_DAYS,
  }).catch((err) => console.warn("[scheduler] expiry email failed:", err?.message));
}
