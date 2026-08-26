/**
 * Batch upsert rows into data tables using admin client.
 * A failed write never throws — one bad table must not crash the pipeline.
 *
 * The metrics writers RETURN their outcome rather than swallowing it. They used to
 * console.error and return void, which is how campaign_metrics_daily sat empty for
 * every user while the cron logged `ok, error_count: 0`: a NOT NULL violation on one
 * malformed row rejected the whole batch, nobody upstream could see it, and the
 * ledger's own emptiness then forced a permanent first-run re-pull of the same bad
 * rows. Callers are expected to surface `error` somewhere durable.
 *
 * @returns {Promise<{ written: number, error: string|null }>}
 */

export async function upsertCoreMetrics(adminClient, rows) {
  if (!rows.length) return { written: 0, error: null };
  const { error } = await adminClient
    .from("campaign_metrics_daily")
    .upsert(rows, { onConflict: "user_id,date,entity_type,entity_id" });
  if (error) console.error("[upsertCoreMetrics]", error.message);
  return { written: error ? 0 : rows.length, error: error?.message || null };
}

export async function upsertBreakdowns(adminClient, rows) {
  if (!rows.length) return { written: 0, error: null };
  const { error } = await adminClient
    .from("campaign_metrics_breakdowns")
    .upsert(rows, { onConflict: "user_id,date,entity_type,entity_id,breakdown_type,breakdown_value" });
  if (error) console.error("[upsertBreakdowns]", error.message);
  return { written: error ? 0 : rows.length, error: error?.message || null };
}

export async function upsertFunnelMetrics(adminClient, rows) {
  if (!rows.length) return { written: 0, error: null };
  const { error } = await adminClient
    .from("campaign_funnel_daily")
    .upsert(rows, { onConflict: "user_id,date,ad_id" });
  if (error) console.error("[upsertFunnelMetrics]", error.message);
  return { written: error ? 0 : rows.length, error: error?.message || null };
}

export async function upsertShopifyOrders(adminClient, userId, row) {
  if (!row) return;
  const { error } = await adminClient
    .from("shopify_orders_daily")
    .upsert({ user_id: userId, ...row }, { onConflict: "user_id,date" });
  if (error) console.error("[upsertShopifyOrders]", error.message);
}

export async function upsertHealthScore(adminClient, userId, campaignId, score) {
  const { error } = await adminClient
    .from("campaign_health_scores")
    .upsert({
      user_id: userId,
      campaign_id: campaignId,
      computed_at: new Date().toISOString(),
      break_even_signal: score.breakEven,
      benchmark_signal: score.benchmark,
      trajectory_signal: score.trajectory,
      funnel_signal: score.funnel,
      segment_signal: score.segment,
      creative_signal: score.creative,
      composite_health: score.compositeHealth,
    }, { onConflict: "user_id,campaign_id" });
  if (error) console.error("[upsertHealthScore]", error.message);
}

export async function upsertDiagnoses(adminClient, userId, campaignId, diagnoses) {
  if (!diagnoses.length) return;

  // Expire old pending diagnoses for rules that fired again
  const ruleKeys = diagnoses.map((d) => d.ruleKey);
  await adminClient
    .from("diagnosis_results")
    .update({ status: "expired", resolved_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("status", "pending")
    .in("rule_key", ruleKeys);

  // Insert new diagnoses
  const rows = diagnoses.map((d) => ({
    user_id: userId,
    campaign_id: campaignId,
    rule_key: d.ruleKey,
    severity: d.severity,
    title: d.title,
    description: d.description || null,
    prescription: d.prescription,
    signal_data: d.signalData || {},
    status: "pending",
  }));

  const { error } = await adminClient.from("diagnosis_results").insert(rows);
  if (error) console.error("[upsertDiagnoses]", error.message);
}
