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

// Natural key for a lifecycle move — the SAME shape the guard dedupes on and the unique
// pending index enforces. Lets a re-emitted move match the open card it continues, so the
// persistent worklist re-ranks it in place instead of inserting a duplicate.
export function lifecycleDedupeKey(entityType, entityId, actionType) {
  return `${entityType}:${entityId}:${actionType}`;
}



/**
 * Upsert lifecycle results for a campaign.
 * @param {object} adminClient - Supabase admin client
 * @param {string} userId
 * @param {string} campaignId
 * @param {{ adEvals?: object, adSetEvals?: object, actions?: Array }} results
 */
export async function upsertLifecycleResults(adminClient, userId, campaignId, results, openKeys = new Set()) {
  const { adEvals, adSetEvals, actions = [] } = results;

  // Build test_evaluations rows. evaluateAdCohort returns { adSets: [...] } — one row
  // per ad set, parented to that set, so each set's own within-set winner is recorded
  // separately. Legacy callers pass a bare { winners, losers } object (single row).
  const evalRows = [];
  const collect = (cohort, level) => {
    if (!cohort) return;
    if (Array.isArray(cohort.adSets)) {
      for (const s of cohort.adSets) evalRows.push(buildEvalRow(userId, campaignId, level, s, s.adsetId || campaignId));
    } else {
      evalRows.push(buildEvalRow(userId, campaignId, level, cohort, campaignId));
    }
  };
  collect(adEvals, "ad");
  collect(adSetEvals, "adset");

  if (evalRows.length) {
    // Expire prior running evals at each level ONCE (before inserting, so we don't
    // expire a row we just wrote), then insert the fresh set.
    for (const level of [...new Set(evalRows.map((r) => r.level))]) {
      await adminClient
        .from("test_evaluations")
        .update({ status: "expired", evaluated_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("campaign_id", campaignId)
        .eq("level", level)
        .eq("status", "running");
    }
    const { error } = await adminClient.from("test_evaluations").insert(evalRows);
    if (error) console.error("[lifecycleUpsert] test_evaluations:", error.message);
  }

  // Insert the NEW moves. A move Blot is KEEPING from a prior run is re-ranked in place
  // (applyWorklistDecisions), never re-inserted — so skip any whose natural key already has an
  // open card (this also guards the unique-pending index). No expiry: nothing the owner still
  // has open is wiped by a reanalyze; the worklist persists and is reconciled, not replaced.
  if (actions.length > 0) {
    const fresh = actions.filter(
      (a) => !openKeys.has(lifecycleDedupeKey(a.entityType, a.entityId || campaignId, a.actionType)),
    );
    if (!fresh.length) return [];

    const actionRows = fresh.map((a) => ({
      user_id: userId,
      campaign_id: campaignId,
      entity_type: a.entityType,
      entity_id: a.entityId || campaignId,
      action_type: a.actionType,
      severity: a.severity,
      reasoning: a.reasoning,
      priority_rank: a.priorityRank ?? null,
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

function buildEvalRow(userId, campaignId, level, evalResult, parentId) {
  const winners = evalResult.winners || [];
  const winner = winners[0];
  return {
    user_id: userId,
    campaign_id: campaignId,
    level,
    parent_id: parentId || campaignId,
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
