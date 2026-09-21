/**
 * Tell the owner their report is ready, on the channels they chose.
 *
 * ⚠️ BOTH CHANNELS ARE POINTERS. The notification and the email carry the headline
 * and one line of what Blot found, then a link. They never carry the recommendation
 * as something to approve from the inbox: a budget change needs the funnel, the
 * segments and the reasoning on screen before anyone says yes to it.
 *
 * ⚠️ THE EMAIL ANSWERS TO THE SCHEDULE'S OWN SWITCH, not to the four toggles in
 * Settings > Notifications. Those govern alerts Blot decides to send; this is a
 * report the owner asked for by name, and silently suppressing it because
 * "performance alerts" is off would be the feature not working.
 *
 * Best-effort: a failed send must not fail the run. The report itself is already
 * persisted and visible in the app either way.
 */

import { sendScheduledReportEmail } from "@/services/email/scheduledReport";

/**
 * @param {object} admin - service-role client
 * @param {object} args
 * @param {object} args.schedule - the campaign_schedules row
 * @param {object} args.campaign - the campaigns row (id, name, meta_campaign_id)
 * @param {object} args.result   - analyzeCampaign's return
 * @param {string|null} args.email
 */
export async function deliverReport(admin, { schedule, campaign, result, email }) {
  const headline = result.headline || "Your campaign report is ready";

  // ⚠️ `summary` AND `headline` ARE THE SAME STRING TODAY. The analyzer lifts its
  // verdict from the body and returns it as both (the full read lives in the report,
  // not in the return), so printing both would show the same sentence twice — as a
  // title and again as its own body. Show it once; the button is what carries the
  // rest. If the analyzer ever returns a genuine second line, this starts using it.
  const summary = result.summary && result.summary !== headline ? result.summary : "";

  if (schedule.notify_in_app) {
    const { error } = await admin.from("notifications").insert({
      user_id: schedule.user_id,
      campaign_id: campaign.meta_campaign_id,
      type: "scheduled_report",
      title: headline,
      body: summary,
      is_critical: false,
      metadata: {
        schedule_id: schedule.id,
        schedule_name: schedule.name,
        campaign_name: campaign.name || null,
        // ⚠️ The entity UUID, not the Meta id. This is what the bell opens the Report
        // tab with, and the panel is addressed by entity. Without it the click falls
        // back to opening a chat, which is the one thing this notification isn't for.
        campaign_entity_id: campaign.id,
        composite_health: result.composite_health || null,
      },
    });
    if (error) console.warn("[scheduler] report notification failed:", error.message);
  }

  if (schedule.notify_email && email) {
    await sendScheduledReportEmail({
      to: email,
      scheduleName: schedule.name,
      campaignName: campaign.name || "your campaign",
      campaignEntityId: campaign.id,
      headline,
      summary,
    }).catch((err) => console.warn("[scheduler] report email failed:", err?.message));
  }
}
