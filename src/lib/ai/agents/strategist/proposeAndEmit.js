/**
 * Shared plan-articulation core.
 *
 * Both the synthetic-trigger path (card submit) and the conversational runBlot
 * path (user confirms the last hard gap in chat) need to turn a gap-complete
 * working_draft into a `blot_decisions.proposed_plan`, then fused-emit the
 * campaign_plans row. This module owns the articulation half so the two paths
 * stay byte-identical; the emit half is `fusedEmitPlanDocument` (sharedHelpers).
 *
 * Extracted verbatim from runSyntheticTrigger's inline block (index.js ~280–333)
 * — no behavior change for the synthetic path.
 */

import { computeDecisionContext } from "./decisionContext";
import { proposePlanWithLLM } from "./llmPlanGenerator";
import { sanityCheck } from "./sanityCheck";
import { isAdaptiveStrategistEnabled } from "./adaptiveStrategist/flag";
import { runAdaptiveArticulation } from "./adaptiveStrategist/runAdaptiveArticulation";

/**
 * Articulate the plan for a gap-complete draft and stamp it onto
 * blot_decisions.proposed_plan (+ decision_context + proposed_plan_meta).
 *
 * Single-shot generate-object call (proposePlanWithLLM), sanity-checked, with a
 * deterministic minimal-safe fallback. Pure w.r.t. its inputs — returns a NEW
 * draft object; does not persist. Returns the original draft unchanged when no
 * viable plan could be produced (caller checks `ok`).
 *
 * @param {Object} args
 * @param {Object} args.workingDraft   — gap-complete draft (all HARD gaps closed)
 * @param {Object} args.contextSnapshot
 * @param {Object} [args.budgetRec]    — already-computed budget recommendation
 * @returns {Promise<{ workingDraft: Object, ok: boolean, source: string|null }>}
 */
export async function articulateProposedPlan({ workingDraft, contextSnapshot, budgetRec }) {
  // Adaptive Strategist (ON by default; kill switch ADAPTIVE_STRATEGIST_ENABLED=false).
  // When enabled, the LLM CHOOSES the strategy and routeObjective builds the structure
  // deterministically — no LLM-articulated numbers. On any failure it returns
  // ok:false and we fall through to the deterministic articulation below, so
  // the flag can never produce a dead end.
  if (isAdaptiveStrategistEnabled()) {
    const adaptive = await runAdaptiveArticulation({ workingDraft, contextSnapshot });
    if (adaptive.ok) {
      const choice = adaptive.workingDraft?.blot_decisions?.proposed_plan_meta?.choice;
      console.log(
        "[articulateProposedPlan] ✓ ADAPTIVE path produced the plan —",
        `objective=${choice?.objective} event=${choice?.conversion_event}`,
        `structure=${choice?.structure_approach} audience=${choice?.audience_approach}`,
      );
      return adaptive;
    }
    console.warn("[articulateProposedPlan] adaptive path declined, using deterministic articulation");
  }

  const decisionContext = computeDecisionContext({
    workingDraft,
    contextSnapshot,
    budgetRecommendation: budgetRec,
  });

  let articulation;
  try {
    articulation = await proposePlanWithLLM({ workingDraft, contextSnapshot, decisionContext });
  } catch (err) {
    // Matches the synthetic path's outer try/catch: an articulator throw means
    // NO proposed_plan this turn (the minimal-safe fallback only runs when the
    // articulator RETURNED a null/invalid plan, not when it threw).
    console.warn("[proposeAndEmit] proposePlanWithLLM threw, continuing without proposed_plan:", err?.message);
    return { workingDraft, ok: false, source: null };
  }

  let sanityResult = null;
  if (articulation.plan) {
    sanityResult = sanityCheck(articulation.plan, {
      decision_context: decisionContext,
      working_draft: workingDraft,
      context_snapshot: contextSnapshot,
    });
  }

  let finalPlan = articulation.plan;
  let finalSource = articulation.source;
  if (!finalPlan || (sanityResult && !sanityResult.ok)) {
    const { buildMinimalSafePlan } = await import("./llmPlanGenerator/minimalSafeFallback");
    finalPlan = buildMinimalSafePlan({ decisionContext, workingDraft, contextSnapshot });
    finalSource = finalPlan ? "minimal_safe_fallback" : "no_viable_path";
  }

  if (!finalPlan) return { workingDraft, ok: false, source: finalSource };

  const nextDraft = {
    ...workingDraft,
    blot_decisions: {
      ...(workingDraft.blot_decisions || {}),
      decision_context: decisionContext,
      proposed_plan: finalPlan,
      proposed_plan_meta: {
        source: finalSource,
        exclusion_auto_injected: sanityResult?.exclusion_auto_injected || null,
        retry_count: 0,
        generated_at: new Date().toISOString(),
        sanity_errors: sanityResult?.ok === false ? sanityResult.errors : null,
      },
    },
    updated_at: new Date().toISOString(),
  };
  return { workingDraft: nextDraft, ok: true, source: finalSource };
}
