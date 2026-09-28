/**
 * The recorded strategy, in the shape the plan pipeline's strategist step returns.
 *
 * ⚠️ ONE DECIDER. The build runs the strategy through the plan pipeline, and that
 * pipeline was written before anything decided the strategy ahead of it: its first step
 * asks Sonnet to choose the objective, structure and cost posture (`generateChoice`),
 * then asks again what a result will cost. By the time build_campaign runs, Blot has
 * decided all of that with the owner and propose_strategy has priced it. Asking again
 * was a second opinion nobody read, two serial model calls on the longest turn in the
 * product, and the source of a target cost that disagreed with the goal the owner
 * agreed to. So the build hands the pipeline these instead. Pure.
 */
import { BLOT_TO_META } from "@/lib/ads/business/objectiveMapping";
import { defaultOptimizationEvent } from "@/lib/ads/plan/resolveOptimization";

/** propose_strategy's bid_posture, as the pipeline's cost posture (see cpaPosture.js). */
const POSTURE = Object.freeze({ neutral: "balanced", aggressive: "scale_volume", profit_protective: "protect_margin" });

const clip = (text, max) => String(text || "").trim().slice(0, max);

/**
 * The ad sets, as the strategy decided them. A strategy recorded before `structure`
 * existed decided nothing here, and could only ever build one prospecting ad set (no list
 * reached the build), so that is what it gets: its own outcome, not a new default.
 */
function structureOf(strategy) {
  const s = strategy.structure;
  if (!s) return { structure_approach: "prospecting_only", budget_control: "cbo" };
  return {
    structure_approach: s.retention_ad_set ? "prospecting_plus_retention" : "prospecting_only",
    budget_control: s.budget_control,
  };
}

export function choiceFromStrategy(strategy) {
  const objective = BLOT_TO_META[strategy.objective] || "OUTCOME_SALES";
  const angles = [...new Map((strategy.ads || []).map((ad) => [ad.angle.trim().toLowerCase(), ad])).values()];
  return {
    objective,
    // The strategy's own event. Only one recorded before the field existed has none, and
    // gets what the objective falls back to.
    conversion_event: strategy.optimization_event || defaultOptimizationEvent(objective),
    ...structureOf(strategy),
    cpa_target_posture: POSTURE[strategy.bid_posture] || "balanced",
    bet: clip(strategy.test_plan?.question || strategy.opening, 600) || "The agreed strategy.",
    angle_directions: angles.slice(0, 8).map((ad) => ({ name: clip(ad.angle, 80), hypothesis: clip(ad.buyer_reason, 500) || clip(ad.angle, 500) })),
    restraint_reasons: [],
    objective_advisory: null,
  };
}

/**
 * The cost per result propose_strategy priced, as decision_context.expected_outcome. It is
 * read off the economics pin recordStrategy writes, so the plan quotes the number the
 * owner agreed to rather than a fresh estimate.
 */
export function expectedOutcomeFromPin(pin) {
  if (!(pin?.projected_cpa_cents > 0)) return null;
  return {
    cents: pin.projected_cpa_cents,
    confidence: pin.projected_confidence || null,
    source: pin.projected_source || null,
    rationale: null,
    weighted_toward: null,
  };
}
