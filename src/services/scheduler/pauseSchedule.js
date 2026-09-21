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

// What each reason means to the person reading it at 7am. No jargon, no blame, and
// each one names the single thing that would start it again.
const REASONS = {
  campaign_not_live: {
    title: "Your scheduled report is paused",
    body: (name) => `${name} isn't live on Meta any more, so there's nothing to report on. Turn the schedule back on whenever the campaign is running again.`,
  },
  trial_ended: {
    title: "Your scheduled report has stopped",
    body: () => "Your free trial has ended, so Blot has stopped watching your campaign. Choose a plan and your morning report picks up where it left off.",
  },
  out_of_credits: {
    title: "Your scheduled report has stopped",
    body: () => "You're out of credits, so this morning's report didn't run. Top up and turn the schedule back on to start it again.",
  },
  meta_disconnected: {
    title: "Your scheduled report is paused",
    body: () => "Blot can't reach your Meta account, so it can't read your campaign. Reconnect in Settings and turn the schedule back on.",
  },
};

/**
 * @param {object} admin - service-role client
 * @param {object} schedule - the campaign_schedules row
 * @param {string} reason - a key of REASONS
 * @param {string|null} campaignName
 * @returns {Promise<{ paused: true, reason: string }>}
 */
export async function pauseSchedule(admin, schedule, reason, campaignName = null) {
  const copy = REASONS[reason];

  await admin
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
