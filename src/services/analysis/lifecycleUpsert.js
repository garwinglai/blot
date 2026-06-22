/**
 * Persist lifecycle evaluation results to DB.
 * Follows upsertDiagnoses pattern: expire old pending, insert new.
 */

// Branches return "warn"; existing CHECK admits "warning". Map for DB compat.
const SEVERITY_MAP = { warn: "warning", critical: "critical", info: "info", watch: "watch", info_above: "info" };
function mapSeverity(s) { return SEVERITY_MAP[s] || s || "info"; }
// Lifecycle CHECK is stricter — only info|warning|critical. Watch promotes to warning.
function mapActionSeverity(s) {
  const v = mapSeverity(s);
  return v === "watch" ? "warning" : v;
}

export { mapActionSeverity };



/**
 * Upsert lifecycle results for a campaign.
 * @param {object} adminClient - Supabase admin client
 * @param {string} userId
 * @param {string} campaignId
 * @param {{ adEvals?: object, adSetEvals?: object, actions?: Array }} results
 */
export async function upsertLifecycleResults(adminClient, userId, campaignId, results) {
  const { adEvals, adSetEvals, actions = [] } = results;

  // Upsert test evaluations (ad-level and adset-level)
  const evalRows = [];
  if (adEvals) {
    evalRows.push(buildEvalRow(userId, campaignId, "ad", adEvals));
  }
  if (adSetEvals) {
    evalRows.push(buildEvalRow(userId, campaignId, "adset", adSetEvals));
  }

  for (const row of evalRows) {
    // Expire previous running evaluations at this level
    await adminClient
      .from("test_evaluations")
      .update({ status: "expired", evaluated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("campaign_id", campaignId)
      .eq("level", row.level)
      .eq("status", "running");

    const { error } = await adminClient.from("test_evaluations").insert(row);
    if (error) console.error("[lifecycleUpsert] test_evaluations:", error.message);
  }

  // Expire old pending actions and insert new ones
  if (actions.length > 0) {
    const actionTypes = actions.map((a) => a.actionType);
    await adminClient
      .from("lifecycle_actions")
      .update({ status: "expired" })
      .eq("user_id", userId)
      .eq("campaign_id", campaignId)
      .eq("status", "pending")
      .in("action_type", actionTypes);

    const actionRows = actions.map((a) => ({
      user_id: userId,
      campaign_id: campaignId,
      entity_type: a.entityType,
      entity_id: a.entityId || campaignId,
      action_type: a.actionType,
      severity: a.severity,
      reasoning: a.reasoning,
      signal_data: a.signalData || {},
      proposed_value: a.proposedValue || {},
      status: "pending",
    }));

    const { data: inserted, error } = await adminClient
      .from("lifecycle_actions")
      .insert(actionRows)
      .select("id, action_type");
    if (error) console.error("[lifecycleUpsert] lifecycle_actions:", error.message);
    return inserted || [];
  }

  return [];
}

function buildEvalRow(userId, campaignId, level, evalResult) {
  const winners = evalResult.winners || [];
  const winner = winners[0];
  return {
    user_id: userId,
    campaign_id: campaignId,
    level,
    parent_id: campaignId,
    variations: JSON.stringify([
      ...(evalResult.winners || []).map(simplify),
      ...(evalResult.losers || []).map(simplify),
      ...(evalResult.inconclusive || evalResult.notReady || []).map(simplify),
    ]),
    winner_entity_id: winner?.id || null,
    winner_reason: winner?.reason || null,
    chi_square_result: winner?.chiSquareResult ? JSON.stringify(winner.chiSquareResult) : "{}",
    status: winner ? "winner_found" : (evalResult.expired?.length ? "expired" : "running"),
  };
}

function simplify(item) {
  return { id: item.id, impressions: item.impressions, conversions: item.conversions, ctr: item.ctr, cpa_cents: item.cpa_cents };
}
