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
 * @param {Object|Promise<Object>} [args.budgetRec] — already-computed budget
 *   recommendation, or a Promise resolving to one. The DEFAULT adaptive path
 *   never reads it (it reads user_inputs, not the cascade output), so callers
 *   can hand in a still-in-flight cascade Promise and run the two concurrently;
 *   only the deterministic FALLBACK below awaits it. Awaiting a plain value is a
 *   no-op, so passing a resolved value stays valid.
 * @param {Object|null} [args.decided] — { choice, expectedOutcome } from a strategy already
 *   decided (build_campaign). Replaces the strategist's model calls and disables the fallback.
 * @returns {Promise<{ workingDraft: Object, ok: boolean, source: string|null }>}
 */
export async function articulateProposedPlan({ workingDraft, contextSnapshot, budgetRec, decided = null }) {
  // Adaptive Strategist — the live path. The LLM CHOOSES the strategy and
  // routeObjective builds the structure deterministically (no LLM-articulated
  // numbers). On any failure it returns ok:false and we fall through to the
  // deterministic articulation below, so this can never produce a dead end.
  //
  // This branch does NOT touch budgetRec, so when the caller passes an in-flight
  // cascade Promise the adaptive articulation runs fully concurrently with it —
  // the Promise is only awaited if we reach the deterministic fallback.
  const adaptive = await runAdaptiveArticulation({ workingDraft, contextSnapshot, decided });
  if (adaptive.ok) {
    return adaptive;
  }
  // ⚠️ NO SECOND DECIDER. The fallback below asks a model to articulate a strategy of its
  // own, which is exactly what a decided strategy must never be built from. A decided
  // strategy that will not route is a build that bails, and build_campaign logs the bail.
  if (decided) {
    console.error("[articulateProposedPlan] the decided strategy did not route (reason logged above)");
    return { workingDraft, ok: false, source: null, reason: adaptive.reason || null };
  }

  // Only here does the deterministic path need the budget number. Resolve it now
  // (a no-op for a plain value; awaits the cascade only on this rare fallback).
  const resolvedBudgetRec = await budgetRec;
  const decisionContext = computeDecisionContext({
    workingDraft,
    contextSnapshot,
    budgetRecommendation: resolvedBudgetRec,
  });

  let articulation;
  try {
    articulation = await proposePlanWithLLM({ workingDraft, contextSnapshot, decisionContext });
  } catch {
    // Matches the synthetic path's outer try/catch: an articulator throw means
    // NO proposed_plan this turn (the minimal-safe fallback only runs when the
    // articulator RETURNED a null/invalid plan, not when it threw).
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
