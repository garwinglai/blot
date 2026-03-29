/**
 * Record outcomes for executed lifecycle actions after 72 hours.
 * Compares pre-action metrics snapshot to current metrics.
 * Called by the daily cron pipeline.
 */

const OUTCOME_DELAY_MS = 72 * 60 * 60 * 1000; // 72 hours

export async function recordOutcome(adminClient, userId) {
  const cutoff = new Date(Date.now() - OUTCOME_DELAY_MS).toISOString();

  // Find executed actions older than 72h without outcome recorded
  const { data: pendingOutcomes } = await adminClient
    .from("decision_log")
    .select("id, campaign_id, action_id, pre_metrics")
    .eq("user_id", userId)
    .is("post_metrics", null)
    .lt("created_at", cutoff);

  if (!pendingOutcomes?.length) return;

  for (const entry of pendingOutcomes) {
    try {
      const { data: postMetrics } = await adminClient
        .from("campaign_metrics_daily")
        .select("spend_cents, impressions, clicks, conversions, conversion_value_cents, roas, ctr, cpc_cents")
        .eq("user_id", userId).eq("campaign_id", entry.campaign_id).eq("entity_type", "campaign")
        .order("date", { ascending: false }).limit(1).maybeSingle();

      if (!postMetrics) {
        console.warn(`[recordOutcome] No post-metrics for campaign ${entry.campaign_id}, skipping`);
        continue;
      }

      const outcome = computeOutcome(entry.pre_metrics, postMetrics);

      await adminClient.from("decision_log").update({
        post_metrics: postMetrics,
        outcome,
        measured_at: new Date().toISOString(),
      }).eq("id", entry.id);
    } catch (err) {
      console.error(`[recordOutcome] Failed for decision_log ${entry.id}:`, err.message);
    }
  }
}

function computeOutcome(pre, post) {
  if (!pre || !post) return "neutral";

  const preCPA = pre.conversions > 0 ? pre.spend_cents / pre.conversions : null;
  const postCPA = post.conversions > 0 ? post.spend_cents / post.conversions : null;
  const preROAS = pre.roas || 0;
  const postROAS = post.roas || 0;

  if (postROAS > preROAS * 1.1 || (postCPA && preCPA && postCPA < preCPA * 0.9)) {
    return "improved";
  }
  if (postROAS < preROAS * 0.9 || (postCPA && preCPA && postCPA > preCPA * 1.1)) {
    return "declined";
  }
  return "neutral";
}
