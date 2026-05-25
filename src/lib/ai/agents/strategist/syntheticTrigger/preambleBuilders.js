/**
 * Pure preamble builders for the synthetic-trigger handler.
 *
 * Dispatched by derived phase. Every builder takes the same shape of state
 * inputs and returns:
 *   {
 *     preamble: string,           // chat text to emit (markdown)
 *     recommendationsPayload?,    // SOFT + INFO rows for the recommendations card (recommendations_review only)
 *   }
 *
 * No LLM. No side effects. Pure functions of state.
 *
 * Scope: NON-GATHER phases only. The gather phase is handled outside this
 * dispatcher (Phase 3 of the intake-conversation refactor) — runSyntheticTrigger
 * branches to runIntakeTurn for gather so the LLM writes the strategist's
 * lead-in instead of the hard-coded "X locked in. Next: Y." preamble that
 * used to live here.
 *
 * The remaining builders (warnings_review, recommendations_review, plan_review,
 * emit) stay deterministic — their math-heavy prose comes out more reliable
 * from composeProfitabilityResponse / buildRecommendations / buildEmitPreamble
 * than from an LLM, and they don't trigger the checklist-feel problem.
 */

import {
  composeProfitabilityResponse,
} from "../sharedHelpers";
import { buildRecommendations } from "../buildRecommendations";
import { buildDecisionNotes } from "@/lib/ads/plan/llmPlanToPlanData";
import {
  bold,
  compose,
  keyMetric,
  nextStep,
  receipt,
  sentences,
} from "@/lib/ai/shared/voicePrimitives";

/**
 * Friendly "what was just locked in" phrasing for the preamble. Tied to the
 * card_type the user just submitted via intake-submit. Keep terse — the
 * preamble's job is to acknowledge + point to the next thing, not to recap.
 */
const SUBMIT_RECEIPT_LABEL = {
  product_pick: "Product locked in",
  product_pricing: "Pricing set",
  budget_schedule: "Budget set",
  budget: "Budget set",
  schedule: "Schedule set",
  meta_pixel: "Pixel locked in",
  geo: "Geo locked in",
  customer_list: "Audience locked in",
  sub_niche: "Sub-niche set",
  catalog: "Catalog noted",
};

/**
 * Main dispatch. Caller passes the post-submit derived phase plus state;
 * this returns the matching builder's output.
 *
 * The gather phase is NOT handled here — runSyntheticTrigger short-circuits
 * to runIntakeTurn before reaching this dispatcher when phase === "gather".
 * Passing phase="gather" returns a defensive fallback string; production
 * code paths never hit it.
 */
export function buildSyntheticTriggerResponse({
  phase,
  justSubmittedCardType,
  workingDraft,
  contextSnapshot,
  gaps,
  budgetRec,
  planEmitted = false,
}) {
  switch (phase) {
    case "warnings_review":
      return buildWarningArticulation({
        justSubmittedCardType, workingDraft, contextSnapshot, budgetRec,
      });
    case "recommendations_review":
      return buildRecommendationsContinuation({
        justSubmittedCardType, workingDraft, contextSnapshot, gaps, budgetRec,
      });
    case "plan_review":
      // Should be rare — fused emit in the synthetic-trigger handler flips
      // phase to "emit" before this dispatcher runs. We keep the branch as a
      // graceful fallback when fused emit fails (so the user still sees the
      // plan summary in chat rather than a blank turn) and inline the prose
      // here instead of routing through buildReviewCardData.
      return buildPlanReadyPreamble({ justSubmittedCardType, workingDraft, budgetRec });
    case "emit":
      return buildEmitPreamble({ justSubmittedCardType, workingDraft, contextSnapshot, budgetRec, planEmitted });
    default:
      // Includes phase="gather" (unreachable in production) — defensive only.
      return { preamble: "Got it." };
  }
}

/**
 * Warnings phase: all HARD inputs filled, soft warnings exist. Articulate
 * the warning + offer refinement options. Delegates to the existing
 * deterministic composer used by runStrategist's empty-response recovery —
 * keeps wording consistent across both code paths.
 */
function buildWarningArticulation({
  workingDraft, contextSnapshot, budgetRec,
}) {
  const productId = workingDraft?.user_inputs?.product_id_choice;
  const products = contextSnapshot?.business?.products || [];
  const product = productId
    ? products.find((p) => p.id === productId || p.shopify_product_id === productId) || null
    : null;
  // composeProfitabilityResponse expects projected_cpa_cents + break_even_cpa_cents
  // + aov_cents + margin_pct on `rec`. Bail with a generic preamble if budgetRec
  // is missing those — caller's contract is to pass a finalized budgetRec.
  if (!budgetRec || budgetRec.projected_cpa_cents == null || budgetRec.break_even_cpa_cents == null) {
    return {
      preamble: sentences([
        `${bold("Heads up.")} The projected cost to acquire a customer is above your break-even cost per customer at these rates.`,
        nextStep("Pick a higher-margin product or raise the product price to make this profitable, or say push to run it anyway."),
      ]),
    };
  }
  return {
    preamble: composeProfitabilityResponse({ rec: budgetRec, product, products }),
  };
}

/**
 * Recommendations phase: all HARD inputs filled, warnings acked (or none),
 * SOFT + INFO gaps remain to surface BEFORE plan articulation. Emits the
 * recommendations card payload so the user can fix high-leverage items
 * (pixel pick, audience upload, etc.) or proceed.
 *
 * Mirrors the LLM-path render at runStrategist.js where finalPhase ===
 * "recommendations_review" attaches recommendations to message metadata.
 */
function buildRecommendationsContinuation({
  justSubmittedCardType, workingDraft, contextSnapshot, gaps, budgetRec,
}) {
  const decisionContext = workingDraft?.blot_decisions?.decision_context || null;
  const recommendationsPayload = buildRecommendations({
    gaps,
    budgetRec,
    contextSnapshot,
    decisionContext,
  });
  const softCount = recommendationsPayload?.soft?.length || 0;

  let preamble;
  if (softCount > 0) {
    preamble = sentences([
      receipt(labelFor(justSubmittedCardType)),
      "A few items worth addressing before launch.",
      nextStep("Review them or proceed to the plan."),
    ]);
  } else {
    // Defensive: phase derived to recommendations_review but builder produced
    // no rows. Don't render an empty card; just acknowledge + move on.
    preamble = sentences([
      receipt(labelFor(justSubmittedCardType)),
      nextStep("Generating the plan."),
    ]);
  }
  return { preamble, recommendationsPayload };
}

/**
 * Emit phase preamble — fired after the synthetic-trigger handler's fused
 * emit succeeds. The campaign_plans row is written; CampaignLinkCard surfaces
 * from message metadata. The plan panel carries the full breakdown, so chat
 * stays brief: a one-line "plan ready" plus a critical-blockers section when
 * something prevents the push to Meta (no Meta connection, no pixel).
 *
 * Soft notes (profitability gaps, audience caveats, seasonality, etc.) are
 * intentionally NOT surfaced in chat — they live in the plan panel and would
 * just duplicate what the user is about to read. Hard blockers stay in chat
 * because they affect whether the next step (push to Meta) is even possible.
 *
 * Deterministic on purpose. The previous LLM-driven approach is a dead path
 * (planAlreadyEmitted is never set true upstream). Generating this server-
 * side guarantees the right shape and zero LLM latency on the emit turn.
 */
function buildEmitPreamble({
  justSubmittedCardType, workingDraft, contextSnapshot, budgetRec, planEmitted,
}) {
  // Fall back to the old short preamble when fused emit didn't actually write
  // a plan — the failure path is rare but the user still needs SOMETHING in
  // chat while ops figures out why the row write failed.
  if (!planEmitted) {
    return buildEmitFallbackPreamble({ justSubmittedCardType, workingDraft, budgetRec });
  }

  // Only blockers surface in chat now. Other decision notes are read off the
  // plan panel itself, so we don't bucket / render them here.
  const decisionNotes = buildDecisionNotes({
    decisionContext: workingDraft?.blot_decisions?.decision_context || null,
    computeBudgetRec: budgetRec,
    contextSnapshot: contextSnapshot || null,
    workingDraft: workingDraft || null,
  });
  const BLOCKER_KEYS = new Set(["no_meta_connection", "pixel_required_missing"]);
  const blockerNotes = decisionNotes.filter((n) => BLOCKER_KEYS.has(n.key));

  const sections = ["Plan ready below."];

  if (blockerNotes.length > 0) {
    const lead = blockerNotes.length === 1
      ? "One thing blocking the push to Meta."
      : `${blockerNotes.length} things blocking the push to Meta.`;
    sections.push(lead);
    for (const n of blockerNotes) {
      // Pass dynamic strings through nextStep so any banned chars from
      // upstream decision-note authors get stripped before render.
      sections.push(nextStep(n.detail));
    }
    sections.push("Ask questions or make changes in chat. We'll connect what's missing before pushing to Meta.");
  } else {
    sections.push("Ask any questions or make changes directly in chat.");
  }

  return { preamble: compose(sections) };
}

/**
 * Fallback preamble for the rare case where the fused-emit row write failed.
 * Mirrors the old short shape so the user isn't left with a blank turn.
 */
function buildEmitFallbackPreamble({ justSubmittedCardType, workingDraft, budgetRec }) {
  const dailyCents = budgetRec?.stated_daily_cents ?? budgetRec?.recommended_daily_cents ?? null;
  const optEvent = pickOptimizationEvent(workingDraft);

  let sized = "";
  if (dailyCents != null && optEvent) {
    sized = `Sized at ${keyMetric(dailyCents, "/day")} in ad spend optimizing for ${bold(optEvent)}.`;
  } else if (dailyCents != null) {
    sized = `Sized at ${keyMetric(dailyCents, "/day")} in ad spend.`;
  }

  return {
    preamble: sentences([
      receipt(labelFor(justSubmittedCardType)),
      receipt("Plan generated"),
      sized,
      nextStep("Open the campaign card to review the full brief."),
    ]),
  };
}

/**
 * Plan review phase fallback — only fires when fused emit failed and we
 * still have a generated proposed_plan in memory. No review card any more,
 * so the preamble just confirms the plan is ready and asks the user to
 * type "commit" if they want to retry.
 */
function buildPlanReadyPreamble({
  justSubmittedCardType, workingDraft, budgetRec,
}) {
  const dailyCents = budgetRec?.stated_daily_cents ?? budgetRec?.recommended_daily_cents ?? null;
  const optEvent = pickOptimizationEvent(workingDraft);

  let sized = "";
  if (dailyCents != null && optEvent) {
    sized = `Sized at ${keyMetric(dailyCents, "/day")} in ad spend optimizing for ${bold(optEvent)}.`;
  } else if (dailyCents != null) {
    sized = `Sized at ${keyMetric(dailyCents, "/day")} in ad spend.`;
  }

  return {
    preamble: sentences([
      receipt(labelFor(justSubmittedCardType)),
      "Plan ready.",
      sized,
      nextStep(`Say "commit" to save it.`),
    ]),
  };
}

// ── Internals ──────────────────────────────────────────────────────────────

function labelFor(cardType) {
  return SUBMIT_RECEIPT_LABEL[cardType] || "Got it";
}

/**
 * Pull the picked optimization_event from the working_draft. Two source paths
 * because the plan articulation can stash it in either place depending on
 * whether the LLM-articulated plan or the minimal-safe-fallback path ran.
 */
function pickOptimizationEvent(workingDraft) {
  const proposed = workingDraft?.blot_decisions?.proposed_plan;
  const fromPlan = proposed?.campaigns?.[0]?.ad_sets?.[0]?.optimization_event;
  if (fromPlan) return fromPlan;
  const fromDecision = workingDraft?.blot_decisions?.decision_context?.recommendation?.primary_path?.optimization_event;
  return fromDecision || null;
}
