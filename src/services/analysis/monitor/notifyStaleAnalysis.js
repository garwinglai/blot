/**
 * notifyStaleAnalysis — nudge the user to re-read a live campaign that hasn't been
 * analyzed in a while. A POINTER, never an alarm: clicking opens the campaign where
 * Analyze lives. The clock is last_analyzed_at (any analysis resets it), so an active
 * user never sees this — it only reaches a campaign that's gone quiet.
 *
 * Dedup + snooze in one: skip if we already nudged THIS campaign within the snooze
 * window (read or unread). So a dismissed nudge doesn't re-fire daily; running the
 * analysis clears it by resetting last_analyzed_at (daysSince drops below the bar).
 *
 * Best-effort: an insert failure logs and returns { created: 0 } — the monitor sweep
 * must never break on one plan's nudge.
 */

// Fire at most once per this many days per campaign (matches the staleness bar).
export const STALE_SNOOZE_DAYS = 7;

export async function notifyStaleAnalysis(adminClient, { userId, campaignId, campaignName = null, daysSince, now = new Date() }) {
  if (!userId || !campaignId) return { created: 0 };

  // Snooze/dedup against any recent stale_analysis notification for this campaign.
  const cutoff = new Date(now.getTime() - STALE_SNOOZE_DAYS * 86400000).toISOString();
  const { data: recent } = await adminClient
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("type", "stale_analysis")
    .gte("created_at", cutoff)
    .limit(1);
  if (recent && recent.length) return { created: 0 };

  const body =
    daysSince != null
      ? `It's been ${daysSince} days since Blot last analyzed this campaign. Open it and run the analysis for a fresh read.`
      : `Blot hasn't analyzed this campaign in a while. Open it and run the analysis for a fresh read.`;

  const { error } = await adminClient.from("notifications").insert({
    user_id: userId,
    campaign_id: campaignId, // the pointer — clicking opens the campaign, where Analyze lives
    type: "stale_analysis",
    title: "Time for a fresh read",
    body,
    is_critical: false, // a pointer, dismissible — never a hard block
    metadata: { campaign_name: campaignName || null, days_since: daysSince ?? null },
  });
  if (error) {
    console.warn("[monitor] stale_analysis insert failed:", error.message);
    return { created: 0, error: error.message };
  }
  return { created: 1 };
}
