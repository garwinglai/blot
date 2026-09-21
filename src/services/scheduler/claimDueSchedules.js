/**
 * Take the schedules that are due, so nothing else takes them too.
 *
 * ⚠️ CLAIM BEFORE WORKING, ALWAYS. An analysis takes minutes and the sweep runs every
 * five, so without a lease the next sweep picks up the same schedule mid-analysis and
 * the owner pays twice for one report. The claim is a conditional update: whoever
 * flips `claimed_at` from null owns the row, and a second sweeper gets nothing back.
 *
 * ⚠️ AND THE LEASE HAS TO EXPIRE. Vercel can kill a function mid-run (a deploy, the
 * duration ceiling), and a claim that never expires would leave that schedule claimed
 * and silently dead forever. A stale claim is reclaimable, so the worst case is one
 * missed morning rather than a feature that quietly stops.
 */

// Comfortably longer than a slow analysis, comfortably shorter than a day. A run
// still holding its claim after this is not running any more; it was killed.
export const LEASE_MINUTES = 20;

/**
 * @param {object} admin - service-role client
 * @param {{ limit?: number, now?: Date }} [opts]
 * @returns {Promise<object[]>} the rows this caller owns
 */
export async function claimDueSchedules(admin, { limit = 3, now = new Date() } = {}) {
  const staleBefore = new Date(now.getTime() - LEASE_MINUTES * 60000).toISOString();

  // Oldest due first, so a backlog drains fairly instead of starving whoever was
  // unlucky enough to be scheduled during a busy hour.
  const { data: candidates, error } = await admin
    .from("campaign_schedules")
    .select("*")
    .eq("is_active", true)
    .not("next_run_at", "is", null)
    .lte("next_run_at", now.toISOString())
    .or(`claimed_at.is.null,claimed_at.lt.${staleBefore}`)
    .order("next_run_at", { ascending: true })
    .limit(limit);

  if (error) throw new Error(`schedule fetch failed: ${error.message}`);
  if (!candidates?.length) return [];

  const claimed = [];
  for (const row of candidates) {
    // The race is settled HERE, in the database, not by the read above. Matching on
    // the claimed_at we just read means a sweeper that lost the race updates zero
    // rows and gets zero rows back, rather than both of them proceeding.
    let query = admin
      .from("campaign_schedules")
      .update({ claimed_at: now.toISOString() })
      .eq("id", row.id);
    query = row.claimed_at === null
      ? query.is("claimed_at", null)
      : query.eq("claimed_at", row.claimed_at);

    const { data: won } = await query.select("id").maybeSingle();
    if (won) claimed.push(row);
  }

  return claimed;
}
