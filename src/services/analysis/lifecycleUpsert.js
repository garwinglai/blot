/**
 * Persist lifecycle evaluation results to DB.
 * Follows upsertDiagnoses pattern: expire old pending, insert new.
 *
 * v5 Phase F additions (master §12 + §15):
 *   - upsertV5Findings(): writes diagnosis_results rows for analyzer findings
 *     using rule_key = stable_id for cross-tick dedup (no schema change —
 *     existing UNIQUE(user_id, campaign_id, rule_key) WHERE status='pending'
 *     idempotently dedups). regression_of + rule_confidence_at_fire stash
 *     in signal_data JSONB. Lifecycle states: open|user_actioned|
 *     auto_resolved|auto_resolved_after_action|auto_resolved_with_new_reasoning|
 *     regressed|user_dismissed (Phase A extended the CHECK).
 *   - upsertV5Recommendations(): writes lifecycle_actions rows pulling
 *     re_evaluation_schedule, suppression_until, meta_learning_impact from
 *     actionTypeTable. Filters proactive recommendations against
 *     isProactiveSafe per master §15 Meta-safe-zone constraint.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §12, §15 | confidence: HIGH.
 */

import { getActionTypeRow, isProactiveSafe } from "@/lib/ads/business/actionTypeTable";

// Source: master §12 finding lifecycle states | confidence: HIGH
const V5_FINDING_STATES = new Set([
  "pending",                            // legacy alias for "open" — used as DB default
  "open", "user_actioned", "auto_resolved",
  "auto_resolved_after_action", "auto_resolved_with_new_reasoning",
  "regressed", "user_dismissed",
  "approved", "dismissed", "expired",   // legacy v4 statuses kept per master §12
]);

// Branches return "warn"; existing CHECK admits "warning". Map for DB compat.
const SEVERITY_MAP = { warn: "warning", critical: "critical", info: "info", watch: "watch", info_above: "info" };
function mapSeverity(s) { return SEVERITY_MAP[s] || s || "info"; }
// Lifecycle CHECK is stricter — only info|warning|critical. Watch promotes to warning.
function mapActionSeverity(s) {
  const v = mapSeverity(s);
  return v === "watch" ? "warning" : v;
}

function nowIso() { return new Date().toISOString(); }
function plusDaysIso(days) { return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(); }

/**
 * Persist v5 analyzer findings to diagnosis_results.
 *
 * Stable-ID dedup via rule_key column: same (user_id, campaign_id, rule_key)
 * with status='pending' is unique-indexed (idx_dr_pending). Re-firing same
 * trigger across ticks is a no-op insert that the DB rejects; we update the
 * existing row's signal_data + severity in place instead.
 *
 * @returns {Array<{ id, rule_key, status }>} inserted/updated rows
 */
export async function upsertV5Findings(adminClient, { userId, campaignId, findings = [] }) {
  if (!findings.length) return [];

  const stableIds = findings.map((f) => f.stable_id).filter(Boolean);

  // Pull any existing rows (any status) for these stable IDs to detect
  // regression_of (auto_resolved → re-firing) and to update-in-place.
  const { data: existing } = await adminClient
    .from("diagnosis_results")
    .select("id, rule_key, status")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .in("rule_key", stableIds);

  const byKey = new Map((existing || []).map((r) => [r.rule_key, r]));
  const inserted = [];

  for (const f of findings) {
    const existingRow = byKey.get(f.stable_id);
    const isRegression = existingRow && existingRow.status?.startsWith("auto_resolved");
    const status = "pending"; // v5 "open" maps to existing "pending" default for backward compat with v4 readers

    const signalData = {
      ...(f.signal_data || {}),
      branch_id: f.branch_id,
      affected_stage: f.affected_stage,
      rule_confidence_at_fire: f.rule_confidence_at_fire || f.confidence || "moderate",
      regression_of: isRegression ? existingRow.id : null,
      observed_pct: f.finding?.observed_pct ?? null,
      expected_band: f.finding?.expected_band ?? null,
      contributing_ads: f.finding?.contributing_ads || [],
      source: f.finding?.source || null,
      next_evaluation_in_hours: f.next_evaluation_in_hours,
    };

    if (existingRow && existingRow.status === "pending") {
      const { error } = await adminClient
        .from("diagnosis_results")
        .update({ severity: mapSeverity(f.severity), title: f.finding?.title, description: f.finding?.summary, signal_data: signalData })
        .eq("id", existingRow.id);
      if (error) console.error("[upsertV5Findings] update:", error.message);
      inserted.push({ id: existingRow.id, rule_key: f.stable_id, status, updated: true });
      continue;
    }

    // If existingRow was auto_resolved/dismissed/expired, mark "regressed" historical state on it
    if (isRegression) {
      await adminClient.from("diagnosis_results")
        .update({ status: "regressed" })
        .eq("id", existingRow.id);
    }

    const row = {
      user_id: userId,
      campaign_id: campaignId,
      rule_key: f.stable_id,
      severity: mapSeverity(f.severity),
      title: f.finding?.title || `${f.branch_id} fired`,
      description: f.finding?.summary || null,
      prescription: (f.recommendations || []).map((r) => r.reasoning).filter(Boolean).join(" / ") || null,
      signal_data: signalData,
      status,
    };

    const { data, error } = await adminClient
      .from("diagnosis_results")
      .insert(row)
      .select("id, rule_key, status")
      .single();
    if (error) console.error("[upsertV5Findings] insert:", error.message);
    if (data) inserted.push(data);
  }

  return inserted;
}

/**
 * Persist v5 recommendations from analyzer findings to lifecycle_actions.
 * Pulls re_evaluation_schedule + suppression_until + meta_learning_impact
 * from actionTypeTable per master §15. Filters out reset-triggering actions
 * proactively (master §15: full reset never proactive — conflict-card only).
 *
 * @returns {Array<{ id, action_type }>} inserted rows
 */
export async function upsertV5Recommendations(adminClient, { userId, campaignId, findings = [] }) {
  // Flatten finding → recommendations[] into one row per recommendation
  const proposedRows = [];
  for (const f of findings) {
    for (const rec of (f.recommendations || [])) {
      const row = getActionTypeRow(rec.action_type);
      if (!row) {
        console.warn(`[upsertV5Recommendations] unknown action_type: ${rec.action_type}`);
        continue;
      }
      // Master §15: full-reset / terminal actions never surface as proactive
      // Blot recommendations — they're conflict-card user choices only.
      if (!isProactiveSafe(rec.action_type)) continue;

      const reEvaluationSchedule = { days: row.reEvaluateAtDays, source: "actionTypeTable §15" };
      const suppressionUntil = row.reEvaluateAtDays.length
        ? plusDaysIso(row.reEvaluateAtDays[0])
        : null;

      proposedRows.push({
        user_id: userId,
        campaign_id: campaignId,
        entity_type: rec.entity_type || "campaign",
        entity_id: rec.entity_id || campaignId,
        action_type: rec.action_type,
        severity: mapActionSeverity(f.severity),
        reasoning: rec.reasoning || null,
        signal_data: {
          finding_stable_id: f.stable_id,
          branch_id: f.branch_id,
          target_stage: rec.target_stage || f.affected_stage,
          suppress_findings_on: row.suppressFindingsOn,
        },
        proposed_value: rec.proposed_value || {},
        status: "pending",
        re_evaluation_schedule: reEvaluationSchedule,
        suppression_until: suppressionUntil,
        meta_learning_impact: row.metaLearningImpact,
      });
    }
  }

  if (!proposedRows.length) return [];

  // Expire old pending rows for the same (entity, action_type) so the
  // existing UNIQUE(user, campaign, entity_type, entity_id, action_type)
  // WHERE status='pending' index doesn't block re-insert.
  const expireKeys = proposedRows.map((r) => ({
    entity_type: r.entity_type, entity_id: r.entity_id, action_type: r.action_type,
  }));
  for (const k of expireKeys) {
    await adminClient
      .from("lifecycle_actions")
      .update({ status: "expired" })
      .eq("user_id", userId).eq("campaign_id", campaignId)
      .eq("entity_type", k.entity_type).eq("entity_id", k.entity_id)
      .eq("action_type", k.action_type)
      .eq("status", "pending");
  }

  const { data, error } = await adminClient
    .from("lifecycle_actions")
    .insert(proposedRows)
    .select("id, action_type");
  if (error) console.error("[upsertV5Recommendations]", error.message);
  return data || [];
}

export { V5_FINDING_STATES, mapSeverity, mapActionSeverity };

// ── Legacy v4 path below — unchanged ──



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
