/**
 * A quiet morning: the check read everything and found nothing a full read would change.
 * The owner still hears that Blot looked, in the bell, with the note itself as the body.
 *
 * In-app only, by choice: a daily "nothing changed" email trains people to ignore the email
 * that matters. A morning that needs a full read goes through deliverReport as before,
 * email included. Best-effort, like deliverReport: a failed insert never fails the run.
 */

/**
 * @param {object} admin - service-role client
 * @param {object} args
 * @param {object} args.schedule - the campaign_schedules row
 * @param {object} args.campaign - the campaigns row (id, name, meta_campaign_id)
 * @param {object} args.result   - analyzeCampaign's return with mode "morning_check"
 */
export async function deliverMorningNote(admin, { schedule, campaign, result }) {
  if (!schedule.notify_in_app || !result.morning_note) return;
  const { error } = await admin.from("notifications").insert({
    user_id: schedule.user_id,
    campaign_id: campaign.meta_campaign_id,
    // Same type as the full report, so the bell styles it the same and a click opens the
    // Report tab, where the last full read the note was checked against is waiting.
    type: "scheduled_report",
    title: `Morning check: ${campaign.name || "your campaign"}`,
    body: result.morning_note,
    is_critical: false,
    metadata: {
      kind: "morning_check",
      schedule_id: schedule.id,
      schedule_name: schedule.name,
      campaign_name: campaign.name || null,
      campaign_entity_id: campaign.id,
      composite_health: result.composite_health || null,
    },
  });
  if (error) console.warn("[scheduler] morning note failed:", error.message);
}
