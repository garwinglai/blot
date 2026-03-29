/**
 * Batch upsert rows into data tables using admin client.
 * Each upsert wrapped in try/catch to prevent one bad row from crashing the pipeline.
 */

export async function upsertCoreMetrics(adminClient, rows) {
  if (!rows.length) return;
  const { error } = await adminClient
    .from("campaign_metrics_daily")
    .upsert(rows, { onConflict: "user_id,date,entity_type,entity_id" });
  if (error) console.error("[upsertCoreMetrics]", error.message);
}

export async function upsertBreakdowns(adminClient, rows) {
  if (!rows.length) return;
  const { error } = await adminClient
    .from("campaign_metrics_breakdowns")
    .upsert(rows, { onConflict: "user_id,date,entity_type,entity_id,breakdown_type,breakdown_value" });
  if (error) console.error("[upsertBreakdowns]", error.message);
}

export async function upsertFunnelMetrics(adminClient, rows) {
  if (!rows.length) return;
  const { error } = await adminClient
    .from("campaign_funnel_daily")
    .upsert(rows, { onConflict: "user_id,date,ad_id" });
  if (error) console.error("[upsertFunnelMetrics]", error.message);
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
