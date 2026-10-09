/**
 * Keep every morning check that actually ran, quiet or not, in campaign_morning_checks.
 *
 * The bell note (deliverMorningNote) is a delivery, and it is skipped when the owner turns
 * in-app notes off, so it cannot be the record. This row is what the Report tab reads ("today's
 * check" above the last full read) and the trail of why Blot decided to look deeper.
 *
 * A morning with no check (no earlier full read, the 7-day safety net, a check that failed)
 * writes nothing: there is no note to keep. Best-effort, never fails the run.
 */

/**
 * @param {object} admin  service-role client
 * @param {object} args
 * @param {string} args.userId
 * @param {string} args.metaCampaignId
 * @param {object} args.first  morningCheckFirst's result
 */
export async function recordMorningCheck(admin, { userId, metaCampaignId, first }) {
  const note = first?.check?.morning_note;
  if (!note || !userId || !metaCampaignId) return;
  const quiet = first.decision === "quiet";
  const { error } = await admin.from("campaign_morning_checks").insert({
    user_id: userId,
    campaign_id: String(metaCampaignId),
    note,
    asked_for_full_read: !quiet,
    reason: quiet ? null : first.why || first.check.what_would_differ || null,
    verdict: first.brief?.verdict ?? null,
  });
  if (error) console.warn("[morningCheck] record failed:", error.message);
}
