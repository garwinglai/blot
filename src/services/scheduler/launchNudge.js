/**
 * Remind the owner, once per stage, that a pushed campaign is still not live.
 *
 * ⚠️ THE BELL NOTE IS THE RECORD, AND IT IS WRITTEN BEFORE THE EMAIL. The sweep sees a waiting
 * agent about three ticks a morning, every morning, so "already sent" has to be read back from
 * somewhere durable. No note saved means no email, or the next tick sends it again.
 */

import { nudgeStage, waitingSince } from "@/lib/scheduler/waitingAgents";
import { sendLaunchNudgeEmail, NUDGE_COPY } from "@/services/email/launchNudge";

/** True when this wait already got this stage's note. A wait restarted by the owner starts clean. */
async function alreadySent(admin, row, stage, since) {
  const { data } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", row.user_id)
    .eq("metadata->>schedule_id", row.id)
    .eq("metadata->>launch_nudge", String(stage))
    .gte("created_at", since.toISOString())
    .limit(1);
  return (data || []).length > 0;
}

/**
 * @param {object} admin - service-role client
 * @param {object} row - a waiting campaign_schedules row with its joined `campaigns`
 * @returns {Promise<boolean>} whether a reminder went out
 */
export async function nudgeWaitingAgent(admin, row, now = new Date()) {
  const campaign = row.campaigns;
  const stage = nudgeStage(row, campaign, now);
  if (!stage) return false;
  if (await alreadySent(admin, row, stage, waitingSince(row, campaign))) return false;

  const name = campaign.name || "Your campaign";
  const copy = NUDGE_COPY[stage];
  const { error } = await admin.from("notifications").insert({
    user_id: row.user_id,
    campaign_id: campaign.meta_campaign_id || null,
    type: "scheduled_report",
    title: copy.heading,
    body: copy.line(name),
    is_critical: false,
    metadata: {
      schedule_id: row.id,
      schedule_name: row.name,
      launch_nudge: stage,
      campaign_name: name,
      campaign_entity_id: campaign.id,
    },
  });
  if (error) {
    console.warn("[scheduler] launch nudge note failed:", error.message);
    return false;
  }

  if (row.notify_email) {
    const { data: authUser } = await admin.auth.admin.getUserById(row.user_id);
    const to = authUser?.user?.email || null;
    if (to) {
      await sendLaunchNudgeEmail({ to, stage, scheduleName: row.name, campaignName: name, campaignEntityId: campaign.id })
        .catch((err) => console.warn("[scheduler] launch nudge email failed:", err?.message));
    }
  }
  return true;
}
