/**
 * Stop a schedule, and tell the owner why.
 *
 * ⚠️ A SCHEDULE THAT STOPS SILENTLY IS WORSE THAN ONE THAT NEVER EXISTED. Someone who
 * set up a morning report and stopped receiving it does not conclude "my trial ended";
 * they conclude Blot is broken, or worse, that their campaign is fine because nothing
 * has flagged it. Every automatic pause says what happened and what to do about it.
 *
 * Pointer notifications only, per the house rule: no action buttons, click through to
 * where the full picture is.
 */

import { clearRun } from "./scheduleState";
import { emailStoppedWatching } from "./stoppedWatchingEmail";
import { MAX_WAIT_DAYS } from "@/lib/scheduler/agentDefaults";

// What each reason means to the person reading it at 7am. No jargon, no blame, and
// each one names the single thing that would start it again.
const REASONS = {
  campaign_not_live: {
    title: "Your agent is paused",
    body: (name) => `${name} isn't live on Meta any more, so there's nothing to report on. Turn the agent back on whenever the campaign is running again.`,
  },
  // ⚠️ THE ONE PAUSE THE OWNER HAS TO UNDO BY HAND. Every other reason here is stamped
  // `campaign_not_live` or clears on its own, and `resumeAutoPaused` brings those back when the
  // campaign starts. This one is the end of a wait, so the copy has to name the switch: an agent
  // that came back on its own a month later would make this message a lie.
  never_launched: {
    title: "Your agent is off",
    body: (name) => `${name} hasn't gone live in ${MAX_WAIT_DAYS} days, so Blot stopped checking on it. Turn the agent back on once the campaign is running.`,
  },
  trial_ended: {
    title: "Your agent has stopped",
    body: () => "Your free trial has ended, so Blot has stopped watching your campaign. Choose a plan and your agent picks up where it left off.",
  },
  out_of_credits: {
    title: "Your agent has stopped",
    body: () => "You're out of credits, so this morning's report didn't run. Top up and turn the agent back on to start it again.",
  },
  meta_disconnected: {
    title: "Your agent is paused",
    body: () => "Blot can't reach your Meta account, so it can't read your campaign. Reconnect in Settings and turn the agent back on.",
  },
};

/**
 * @param {object} admin - service-role client
 * @param {object} schedule - the campaign_schedules row
 * @param {string} reason - a key of REASONS
 * @param {string|null} campaignName
 * @param {object} [opts]
 * @param {boolean} [opts.stillLive] - the campaign is live on Meta, so ads keep spending while
 *   nobody watches. Out of credits and Meta unreachable also email in that case (a trial that
 *   ended has its own email, services/trialEnded).
 * @returns {Promise<{ paused: boolean, reason: string, error?: string }>}
 */
export async function pauseSchedule(admin, schedule, reason, campaignName = null, { stillLive = false } = {}) {
  const copy = REASONS[reason];

  // ⚠️ NO WORD WITHOUT THE WRITE. A refused update leaves the row exactly as it was, so the
  // same sweep finds it again on its next tick and says it again. `never_launched` was refused
  // by the table's CHECK list and emailed one owner three times a morning for three weeks.
  const { error } = await admin
    .from("campaign_schedules")
    .update({
      is_active: false,
      paused_reason: reason,
      // ⚠️ Cleared, not left behind. A paused schedule with a due date would be
      // claimed the moment someone reactivates it, firing a report for a morning
      // that has already passed. Reactivating recomputes it from now.
      next_run_at: null,
      ...clearRun({ status: "skipped", error: reason }),
    })
    .eq("id", schedule.id);
  if (error) {
    console.warn(`[scheduler] pause ${reason} not saved:`, error.message);
    return { paused: false, reason, error: error.message };
  }

  // Before the bell note, so the once-a-day check doesn't find the note it is about to write.
  await emailStoppedWatching(admin, { userId: schedule.user_id, reason, campaignName, stillLive });

  if (copy) {
    await admin.from("notifications").insert({
      user_id: schedule.user_id,
      campaign_id: schedule.meta_campaign_id || null,
      type: "scheduled_report",
      title: copy.title,
      body: copy.body(campaignName || "Your campaign"),
      is_critical: false,
      metadata: {
        schedule_id: schedule.id,
        schedule_name: schedule.name,
        paused_reason: reason,
        campaign_name: campaignName || null,
        campaign_entity_id: schedule.campaign_entity_id,
      },
    }).then(({ error }) => {
      if (error) console.warn("[scheduler] pause notification failed:", error.message);
    });
  }

  return { paused: true, reason };
}
