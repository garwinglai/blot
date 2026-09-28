/**
 * restrategizeOnEdit — re-run the adaptive strategist when a user edits a
 * generated plan, and return a reasoned DIFF of the follow-on changes Blot would
 * make (fewer ad sets, fewer ads, a shallower optimization event, ...).
 *
 * This is the edit-path counterpart to runAdaptiveArticulation: the SAME
 * strategist, fed the SAME real inputs (cohort, brand, economics via
 * loadStrategistContext + the original working_draft) — NOT the degraded
 * cohort:null deterministic structure recompute. The LLM decides; we diff its
 * call against the plan as it stands and surface the delta.
 * We never mutate the plan here — suggest only.
 *
 * Dependency-injected (loadContext / runStrategist) so it's unit-testable.
 */

import { loadStrategistContext } from "@/lib/ai/agents/strategist/loadContext";
import { buildAdaptiveStrategistInput } from "@/lib/ai/agents/strategist/adaptiveStrategist/buildAdaptiveStrategistInput";
import { runAdaptiveStrategist } from "@/lib/ai/agents/strategist/adaptiveStrategist/runAdaptiveStrategist";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { learningPhaseViabilityCheck } from "./learningPhaseViability";
import { toDailyCents } from "@/lib/utils/budget";
import {
  hasStrategicEdit,
  syncDraftFromPlan,
  diffStrategyAgainstPlan,
  reconstructWorkingDraftFromPlan,
} from "./restrategizeDiff";

/**
 * Guardrail (no hard blocks): after the edit, is the plan still sound? Runs the
 * learning-phase viability check against the strategist's RECOMMENDED structure
 * (its ad-set count) at the edited budget. Returns a soundness warning plus the
 * concrete recommendations the viability engine computes (min budget to clear the
 * learning phase, a cheaper objective) so Blot can offer them. Best-effort.
 * @returns {{ warnings: string[], recommendations: { budgetCents?: number, objective?: string } }}
 */
function computeRethinkGuardrail(planData, structure) {
  const out = { warnings: [], recommendations: {} };
  try {
    const pd = planData || {};
    const duration = pd.schedule?.duration_days || 14;
    const dailyCents =
      pd.daily_budget_cents || toDailyCents(pd.budget_cents || 0, pd.budget_period || "daily", duration);
    if (!dailyCents) return out;
    const obj = pd.objective || "SALES";
    const metaObj = obj.startsWith("OUTCOME_") ? obj : `OUTCOME_${obj}`;
    const via = learningPhaseViabilityCheck({
      dailyBudgetCents: dailyCents,
      // Sized on what a result is expected to cost (the commitment), the same basis the build used.
      targetCpaCents: pd.commitment?.expected_cost_per_result_cents
        ?? structure?.economics?.target_cpa_cents ?? pd.success_metrics?.target_cpa_cents ?? null,
      adSetCount: (structure?.ad_sets || []).length || 1,
      metaObjective: metaObj,
      industryCategory: pd.industry || null,
      brandKit: { industry: pd.industry },
      resolvedBenchmarks: pd.resolved_metrics
        ? { cpmCents: pd.resolved_metrics.cpmCents, ctrPct: pd.resolved_metrics.ctrPct, cvrPct: pd.resolved_metrics.cvrPct }
        : null,
    });
    if (via?.learningPhaseRisk && via.learningPhaseRisk !== "healthy") {
      if (via.warning) out.warnings.push(via.warning);
      if (via.recommendedBudgetCents) out.recommendations.budgetCents = via.recommendedBudgetCents;
      if (via.recommendedObjective) out.recommendations.objective = via.recommendedObjective;
    }
  } catch {
    /* best-effort */
  }
  return out;
}

/**
 * runRethink — the guard-free core: re-run the strategist against `planData` and
 * return the reasoned diff + soundness guardrail. Used directly by the
 * reevaluate_plan chat turn (the edit already happened, so there's no "before"),
 * and by restrategizeOnEdit (which adds the did-a-strategic-field-change guard).
 *
 * @returns {Promise<{ ok, suggestions?, warnings?, recommendations?, bet?, reason? }>}
 */
export async function runRethink(args) {
  // Meter the strategist re-run's LLM calls (router reads the ALS store).
  return runWithUsageMeter(
    args?.userId && args?.supabase
      ? { userId: args.userId, supabase: args.supabase, action: "restrategize" }
      : null,
    () => runRethinkImpl(args),
  );
}

async function runRethinkImpl({
  supabase,
  userId,
  conversationId,
  planData,
  loadContext = loadStrategistContext,
  runStrategist = runAdaptiveStrategist,
}) {
  if (!conversationId) return { ok: false, reason: "no_conversation" };

  // loadStrategistContext reads working_draft + strategist_cache from the
  // conversation ROW's metadata (it does NOT fetch the row itself), so load the
  // row here and pass it — otherwise working_draft comes back null.
  const { data: conversation } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();
  const ctx = await loadContext({ supabase, userId, conversationId, conversation });
  const contextSnapshot = ctx?.context_snapshot || null;
  if (!contextSnapshot) return { ok: false, reason: "no_context" };
  // Prefer the original working_draft; fall back to reconstructing the strategist
  // inputs from plan_data when the conversation has none (older plans / cleared
  // drafts). plan_data carries the committed economics, so it's a sound source.
  const workingDraft = ctx?.working_draft || reconstructWorkingDraftFromPlan(planData);

  const editedDraft = syncDraftFromPlan(workingDraft, planData);
  const { builderInput, economics } = buildAdaptiveStrategistInput({
    workingDraft: editedDraft,
    contextSnapshot,
  });

  const ui = editedDraft.user_inputs || {};
  const statedIntent = ui.objective_preference
    ? { objective: ui.objective_preference, goal: ui.campaign_goal || null }
    : null;
  const productName = planData?.product_focus?.name || "this product";

  const result = await runStrategist({ builderInput, contextSnapshot, economics, statedIntent, productName });
  if (!result?.ok) return { ok: false, reason: result?.reason || "strategist_failed" };

  const suggestions = diffStrategyAgainstPlan({
    choice: result.choice,
    structure: result.structure,
    planData,
  });
  const guardrail = computeRethinkGuardrail(planData, result.structure);

  return {
    ok: true,
    suggestions,
    warnings: guardrail.warnings,
    recommendations: guardrail.recommendations,
    bet: result.choice?.bet || null,
    // The strategist's own read — lets Blot compare its recommendation to the
    // current plan (CBO vs ABO, objective fit) and flag a mis-fit edit. When
    // objective_advisory is set, the user's objective conflicts with the business
    // (e.g. Leads on an ecom product) and Blot should recommend reverting.
    strategist: {
      objective: result.choice?.objective || null,
      conversion_event: result.choice?.conversion_event || null,
      budget_control: result.choice?.budget_control || null,
      cpa_target_posture: result.choice?.cpa_target_posture || null,
      objective_advisory: result.choice?.objective_advisory || null,
    },
  };
}

/**
 * restrategizeOnEdit — runRethink gated by the "did a strategic field change?"
 * guard. Used by the chat-edit path (propose_plan_edit), where the edit is
 * proposed (not yet applied) so there's a real before/after to diff.
 * @returns {Promise<{ ok, suggestions?, warnings?, recommendations?, bet?, reason? }>}
 */
export async function restrategizeOnEdit({
  supabase,
  userId,
  conversationId,
  beforePlanData,
  afterPlanData,
  loadContext = loadStrategistContext,
  runStrategist = runAdaptiveStrategist,
}) {
  if (!hasStrategicEdit(beforePlanData, afterPlanData)) {
    return { ok: false, reason: "no_strategic_edit" };
  }
  return runRethink({ supabase, userId, conversationId, planData: afterPlanData, loadContext, runStrategist });
}
