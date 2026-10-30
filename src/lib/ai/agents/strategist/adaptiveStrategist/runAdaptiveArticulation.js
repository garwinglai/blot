/**
 * runAdaptiveArticulation — the flag-gated alternative to the deterministic
 * articulateProposedPlan path.
 *
 * Instead of computeDecisionContext (SALES-locked strategy) → proposePlanWithLLM
 * (LLM articulates), this lets the LLM CHOOSE the strategy and computes every
 * number deterministically via routeObjective:
 *
 *   assemble input → runAdaptiveStrategist (LLM picks objective/event/structure,
 *   code builds the structure) → convert structure to the campaigns[] proposed_plan
 *   → synthesize the decision_context economics block downstream reads.
 *
 * Returns the SAME { workingDraft, ok, source } contract articulateProposedPlan
 * returns, so it's a drop-in branch. On any failure it returns ok:false and the
 * caller falls back to the deterministic path — the flag never risks a dead end.
 *
 * `runStrategist` is injected for testability (defaults to the real orchestrator).
 */

import { runAdaptiveStrategist as defaultRunStrategist } from "./runAdaptiveStrategist";
import { buildAdaptiveStrategistInput } from "./buildAdaptiveStrategistInput";
import { structureToProposedPlan } from "./structureToProposedPlan";
import { buildPriorKnowledge } from "@/services/analysis/priorKnowledge";
import { isUpperFunnelObjective } from "@/lib/ads/business/objectiveMapping";

/**
 * Synthesize the decision_context economics block downstream consumers read
 * (llmPlanToPlanData fills target_cpa/break_even from primary_path;
 * buildDecisionNotes reads objective/optimization_event/expected_outcome).
 * The adaptive path computes break-even + target CPA deterministically; it does
 * NOT compute an expected (Bayesian-blended) CPA, so expected_outcome stays null
 * and the profitability-gap note degrades gracefully (does not fire).
 */
function buildAdaptiveDecisionContext({ choice, structure, grounding }) {
  const econ = structure?.economics || {};
  const numbers = grounding?.numbers || {};
  const adSets = Array.isArray(structure?.ad_sets) ? structure.ad_sets : [];
  const objective = choice?.objective || structure?.campaign?.objective || "OUTCOME_SALES";

  // Upper-funnel objectives (Traffic / Engagement / Awareness) have no
  // conversion value, so no CPA bar exists. buildUpperFunnelPlan deliberately
  // returns target/break-even null and carries a cost-per-result instead. Honor
  // that: do NOT backfill the CPA from the strategy-independent `numbers` (which
  // are conversion-value math). Sending a real-looking CPA to the plan — and
  // then to the analysis ledger — would make future Blot judge reach against a
  // sale bar. A null CPA here is the honest, correct value.
  const upperFunnel = isUpperFunnelObjective(objective);
  // The grounded cost-per-result provenance (confidence + source) from the
  // cited funnelEstimator, so the plan + analysis can weight it — exactly how
  // expected_cpa carries its own confidence/source. Null when ungrounded.
  const resultCost = grounding?.result_cost || null;
  // The conversion objectives' EXPECTED cost per result — the model's reasoned
  // weighing of this product's own history against category research (step 3.6).
  // llmPlanToPlanData reads expected_outcome.projected_cpa_cents/confidence/source
  // into the plan brief's "expected cost" trio; before this it was hardcoded
  // null and the adaptive path showed no expected cost at all. Null for
  // upper-funnel / when there's no history and no research to stand on.
  const expectedOutcome = grounding?.expected_outcome || null;

  return {
    current_state: {},
    feasibility: { asc_available: false, retention_ad_set_viable: adSets.length > 1 },
    recommendation: {
      primary_path: {
        objective,
        // The structure's ad-set event is the REAL one (buildSalesPlan may cascade
        // PURCHASE → ATC under the learning floor), so prefer it over the raw choice.
        optimization_event: adSets[0]?.optimization_event || choice?.conversion_event || null,
        delivery_type: choice?.budget_control === "abo"
          ? "MANUAL_ABO_ADVANTAGE_AUDIENCE"
          : "MANUAL_CBO_ADVANTAGE_AUDIENCE",
        ad_set_count: adSets.length,
        // CPA bar: null for upper-funnel (no conversion), the builder's/grounded
        // number for conversion objectives.
        target_cpa_cents: upperFunnel ? null : (econ.target_cpa_cents ?? numbers.targetCpaCents ?? null),
        break_even_cpa_cents: upperFunnel ? null : (numbers.breakEvenCpaCents ?? null),
        // Upper-funnel's bar is cost-per-result (click / engagement / reach),
        // carried from the builder with its grounded confidence + source, plus
        // the weekly volume the builder projected from it. All null until a test
        // (or the cited estimator) grounds the cost.
        expected_cost_per_result_cents: upperFunnel ? (econ.expected_cost_per_result_cents ?? null) : null,
        expected_cost_per_result_confidence: upperFunnel ? (resultCost?.confidence ?? null) : null,
        expected_cost_per_result_source: upperFunnel ? (resultCost?.source ?? null) : null,
        projected_weekly_results: upperFunnel ? (econ.projected_weekly_results ?? null) : null,
        // Conversion objectives only: the reasoned expected cost per result +
        // its provenance. Shape matches what llmPlanToPlanData reads
        // (projected_cpa_cents / confidence / source); rationale + weighted_toward
        // ride along for the brief's "why this number" disclosure.
        expected_outcome:
          !upperFunnel && expectedOutcome
            ? {
                projected_cpa_cents: expectedOutcome.cents,
                confidence: expectedOutcome.confidence,
                source: expectedOutcome.source,
                rationale: expectedOutcome.rationale,
                weighted_toward: expectedOutcome.weighted_toward,
              }
            : null,
        // Honor-but-advise: when the strategist honored an explicit objective
        // request but flagged a tradeoff, carry it so buildDecisionNotes emits
        // an info-level note (surfaced in the plan + chat voice). Null otherwise.
        objective_advisory: choice?.objective_advisory || null,
        source: "adaptive_strategist",
      },
    },
  };
}

/**
 * @param {Object} args
 * @param {Object} args.workingDraft
 * @param {Object} args.contextSnapshot
 * @param {Function} [args.runStrategist] - injected runAdaptiveStrategist (tests)
 * @returns {Promise<{ workingDraft: Object, ok: boolean, source: string|null }>}
 */
export async function runAdaptiveArticulation({ workingDraft, contextSnapshot, decided = null, runStrategist = defaultRunStrategist }) {
  const { builderInput, economics } = buildAdaptiveStrategistInput({ workingDraft, contextSnapshot });

  // The user's explicit ask, captured at plan-start (propose_campaign_start →
  // user_inputs). When present, the strategist honors it and advises on any
  // tradeoff; absent → it infers the objective from business signals (default).
  const ui = workingDraft?.user_inputs || {};
  const statedIntent =
    ui.objective_preference || ui.campaign_goal
      ? { objective: ui.objective_preference || null, goal: ui.campaign_goal || null }
      : null;

  // Prior knowledge — this product's own past-campaign learnings, curated once
  // and threaded to BOTH the strategist prompt (reference for the decision) and
  // the proposed_plan_meta (so the plan brief UI shows the same object). Learnings
  // load account-wide, so scope to the chosen product. Objective-matched when the
  // user stated one. Null (→ no injection) when there are no priors.
  const productId = ui.product_id_choice || null;
  const priorKnowledge = buildPriorKnowledge(contextSnapshot?.meta?.past_winning_angles, {
    objective: ui.objective_preference || null,
    productId,
  });
  const productName =
    contextSnapshot?.business?.products?.find((p) => p.id === productId)?.name ||
    contextSnapshot?.business?.products?.find((p) => p.id === productId)?.title ||
    "this product";

  let result;
  try {
    result = await runStrategist({
      builderInput, contextSnapshot, economics, statedIntent, priorKnowledge, productName,
      // A strategy already decided (build_campaign) replaces both model calls: the choice
      // and the expected cost. See strategyChoice.js.
      ...(decided && {
        generateChoice: async () => decided.choice,
        projectExpectedCost: async () => decided.expectedOutcome ?? null,
        // Traffic's cost too: the strategy priced a landing page view once (planGoal.js), and a
        // second, cost-per-CLICK grounding here would size the build on a different number.
        groundResultCost: async ({ objective }) => (isUpperFunnelObjective(objective) && decided.expectedOutcome?.cents > 0
          ? { cents: decided.expectedOutcome.cents, confidence: decided.expectedOutcome.confidence, source: decided.expectedOutcome.source }
          : null),
      }),
    });
  } catch (err) {
    console.warn("[adaptiveStrategist] runAdaptiveStrategist threw, falling back:", err?.message);
    return { workingDraft, ok: false, source: null, reason: err?.message || null };
  }

  // The reason travels with the failure, so a build that bails can say why (dogfood 2026-10-29:
  // it said "couldn't articulate a plan", and Blot made up a missing Meta connection).
  if (!result?.ok) {
    console.warn("[adaptiveStrategist] no viable choice, falling back:", result?.reason);
    return { workingDraft, ok: false, source: null, reason: result?.reason || null };
  }

  const proposedPlan = structureToProposedPlan(result.structure, result.choice);
  if (!proposedPlan?.campaigns?.length) {
    return { workingDraft, ok: false, source: null };
  }

  const decisionContext = buildAdaptiveDecisionContext(result);

  const nextDraft = {
    ...workingDraft,
    blot_decisions: {
      ...(workingDraft.blot_decisions || {}),
      decision_context: decisionContext,
      proposed_plan: proposedPlan,
      proposed_plan_meta: {
        source: "adaptive_strategist",
        choice: result.choice,
        grounding: result.grounding,
        // The curated priors the strategist referenced — carried so llmPlanToPlanData
        // can persist them into plan_data for the plan brief's disclosure. Null when
        // the product has no past campaigns.
        prior_learnings: priorKnowledge || null,
        retry_count: 0,
        generated_at: new Date().toISOString(),
      },
    },
    updated_at: new Date().toISOString(),
  };
  return { workingDraft: nextDraft, ok: true, source: "adaptive_strategist" };
}
