/**
 * Pure preamble builders for the synthetic-trigger handler.
 *
 * Dispatched by derived phase — the most informative signal post-submit.
 * Every builder takes the same shape of state inputs and returns:
 *   {
 *     preamble: string,           // chat text to emit (markdown)
 *     intakeCardRequest?,         // request for the NEXT intake card (gather phase only)
 *     reviewCardData?,            // payload for the review card (plan_review only)
 *   }
 *
 * No LLM. No side effects. Pure functions of state.
 *
 * Architectural note: these replace the LLM's "what to say next" responsibility
 * on intake-submit turns. The LLM kept stalling, reflexively re-extracting
 * already-confirmed budgets, or re-articulating warnings the user had just
 * acknowledged. The deterministic path uses the same state computations
 * (decisionContext, budgetRec, proposed_plan) that the LLM would have read
 * from system-prompt context — but skips the LLM round trip entirely.
 */

import {
  composeProfitabilityResponse,
  enrichIntakeCardRequest,
  buildReviewCardData,
} from "../sharedHelpers";

/**
 * Map a gap.field (from gapClassifier) to the card_type the LLM would have
 * used in request_intake_card. The intake-submit handler accepts the same
 * card_type strings, so this also matches what the frontend's
 * StrategistCardShell flows expect.
 *
 * Pricing-related gaps (aov_cents / price_cents / margin_pct / product_url /
 * product_type) all surface the same product_pricing card — the card asks for
 * all of these together.
 */
const GAP_TO_CARD_TYPE = {
  product_id: "product_pick",
  aov_cents: "product_pricing",
  price_cents: "product_pricing",
  margin_pct: "product_pricing",
  product_url: "product_pricing",
  product_type: "product_pricing",
  geo: "geo",
  customer_list_choice: "customer_list",
  pixel_id: "meta_pixel",
  budget: "budget_schedule",
  schedule: "budget_schedule",
  sub_niche: "sub_niche",
};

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
 * Friendly "what's next" phrasing for the next hard gap. Used by the gather
 * preamble. Keep short — the intake card itself surfaces below with its own
 * title and subtitle, so this is just the bridge sentence.
 */
const NEXT_CARD_LABEL = {
  product_pick: "pick a product",
  product_pricing: "product pricing and margin",
  budget_schedule: "your budget and timeline",
  meta_pixel: "your Meta pixel",
  geo: "geo targeting",
  customer_list: "audience strategy",
  sub_niche: "sub-niche compliance",
};

/**
 * Main dispatch. Caller passes the post-submit derived phase plus state;
 * this returns the matching builder's output.
 */
export function buildSyntheticTriggerResponse({
  phase,
  justSubmittedCardType,
  workingDraft,
  contextSnapshot,
  gaps,
  budgetRec,
}) {
  switch (phase) {
    case "gather":
      return buildGatherContinuation({
        justSubmittedCardType, workingDraft, contextSnapshot, gaps,
      });
    case "warnings_review":
      return buildWarningArticulation({
        justSubmittedCardType, workingDraft, contextSnapshot, budgetRec,
      });
    case "plan_review":
      return buildReviewPreamble({
        justSubmittedCardType, workingDraft, contextSnapshot, budgetRec,
      });
    case "emit":
      // Defensive: synthetic-trigger flow should never reach emit (no card
      // submission directly commits a plan — commit_propose is a free-form
      // LLM-path action). If it somehow does, emit empty so the message
      // pipeline doesn't crash; the message still carries plan_document.
      return { preamble: "" };
    default:
      return { preamble: "Got it." };
  }
}

/**
 * Gather phase: more HARD gaps remain. Acknowledge what was just locked,
 * name the next missing piece, surface the next intake card.
 */
function buildGatherContinuation({
  justSubmittedCardType, workingDraft, contextSnapshot, gaps,
}) {
  const nextGap = gaps?.hard?.[0];
  if (!nextGap) {
    // Defensive: phase should never be "gather" with zero hard gaps. If it
    // somehow is, emit a placeholder rather than crashing.
    return {
      preamble: `${labelFor(justSubmittedCardType)}. Standing by — let me know what you want to refine.`,
    };
  }
  const nextCardType = GAP_TO_CARD_TYPE[nextGap.field];
  if (!nextCardType) {
    // Unknown gap field. Surface defensively.
    return {
      preamble: `${labelFor(justSubmittedCardType)}. Next: ${nextGap.field}.`,
    };
  }
  const nextLabel = NEXT_CARD_LABEL[nextCardType] || nextCardType;
  const preamble = `${labelFor(justSubmittedCardType)}. Next: ${nextLabel}.`;
  const intakeCardRequest = enrichIntakeCardRequest(
    { card_type: nextCardType, reason: nextGap.reason || "Required to size the campaign." },
    contextSnapshot,
    workingDraft,
  );
  return { preamble, intakeCardRequest };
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
      preamble: "Heads up — projected cost per customer is above your break-even at these rates. Pick a higher-margin product or raise the price to make this profitable, or say push to run it anyway.",
    };
  }
  return {
    preamble: composeProfitabilityResponse({ rec: budgetRec, product, products }),
  };
}

/**
 * Plan review phase: all HARD inputs filled, no warnings (or already
 * acknowledged), plan articulated. Preamble points at the review card and
 * names the two next actions (chat refinement or commit).
 *
 * The review_card_data attaches to the assistant message metadata so the
 * frontend can render the StrategistReviewCard without a follow-up fetch.
 */
function buildReviewPreamble({
  justSubmittedCardType, workingDraft, contextSnapshot, budgetRec,
}) {
  const reviewCardData = buildReviewCardData(workingDraft, contextSnapshot);
  const dailyCents = budgetRec?.stated_daily_cents ?? budgetRec?.recommended_daily_cents ?? null;
  const optEvent = pickOptimizationEvent(workingDraft);

  let preamble;
  if (dailyCents != null && optEvent) {
    preamble = `${labelFor(justSubmittedCardType)}. Plan ready for your review. Sized at **${formatDollars(dailyCents)}/day** with **${optEvent}** as the optimization signal. Tweak any field by chatting (e.g. "change budget to $80"), or say "commit" to send it to Meta.`;
  } else if (dailyCents != null) {
    preamble = `${labelFor(justSubmittedCardType)}. Plan ready for your review. Sized at **${formatDollars(dailyCents)}/day**. Tweak any field by chatting, or say "commit" to send it to Meta.`;
  } else {
    preamble = `${labelFor(justSubmittedCardType)}. Plan ready for your review. Tweak any field by chatting, or say "commit" to send it to Meta.`;
  }
  return { preamble, reviewCardData };
}

// ── Internals ──────────────────────────────────────────────────────────────

function labelFor(cardType) {
  return SUBMIT_RECEIPT_LABEL[cardType] || "Got it";
}

function formatDollars(cents) {
  if (cents == null || !Number.isFinite(cents)) return "?";
  return `$${(cents / 100).toFixed(0)}`;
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
