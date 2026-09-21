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
import { splitHeadline } from "@/lib/scheduler/reportCopy";

/**
 * @param {object} admin - service-role client
 * @param {object} args
 * @param {object} args.schedule - the campaign_schedules row
 * @param {object} args.campaign - the campaigns row (id, name, meta_campaign_id)
 * @param {object} args.result   - analyzeCampaign's return
 * @param {string|null} args.email
 */
export async function deliverReport(admin, { schedule, campaign, result, email }) {
  // ⚠️ THE VERDICT ONLY, AND NOTHING UNDER IT. The analyzer's `headline` is its
  // opening PARAGRAPH and carries markdown — a live run put 350 characters of prose
  // and a literal `**$24.58**` into a notification title. splitHeadline lifts the
  // verdict out of it; `rest` is deliberately DROPPED rather than used as the body.
  //
  // What it held was the arithmetic behind the verdict ("$24.58 against a $32.33
  // break-even, ROAS slid from 2.65 to 2.13") — numbers nobody can act on from a
  // dropdown, under a line that already said what they mean. A notification is a
  // pointer: the verdict, the campaign it is about, and one click to the read where
  // those numbers sit next to the funnel that explains them.
  const { headline: verdict } = splitHeadline(result.headline);
  const headline = verdict || "Your campaign report is ready";

  if (schedule.notify_in_app) {
    const { error } = await admin.from("notifications").insert({
      user_id: schedule.user_id,
      campaign_id: campaign.meta_campaign_id,
      type: "scheduled_report",
      title: headline,
      // Empty on purpose — the verdict above is the whole message. See the note above.
      body: "",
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

  // ⚠️ THE EMAIL CARRIES NO VERDICT, unlike the notification above. In the app the
  // read is one click away and the recommendations are approvable; in an inbox a
  // conclusion arrives with none of the funnel or per-ad numbers behind it, and
  // nothing can be done about it there anyway. So the email says an analysis ran and
  // points at it. See scheduledReport.
  if (schedule.notify_email && email) {
    await sendScheduledReportEmail({
      to: email,
      scheduleName: schedule.name,
      campaignName: campaign.name || "your campaign",
      campaignEntityId: campaign.id,
    }).catch((err) => console.warn("[scheduler] report email failed:", err?.message));
  }
}
