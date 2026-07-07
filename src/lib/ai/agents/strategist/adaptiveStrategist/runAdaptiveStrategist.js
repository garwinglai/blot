/**
 * runAdaptiveStrategist — the invert's core orchestration (BLOT-GENERIC-STRATEGIST-PLAN.md §13).
 *
 * Pipeline (P1 split, one model round-trip):
 *   1. Precompute strategy-INDEPENDENT numbers + availability manifest + legal menu.
 *   2. LLM picks a STRATEGY CHOICE (objective/event/structure/audience/angles) —
 *      no numbers, enforced by StrategyChoiceSchema (.strict, zero numeric fields).
 *   3. Validate the choice is legal + buildable (defense in depth past the enums).
 *   4. Route the choice to the EXISTING per-objective builder (routeObjective →
 *      buildSalesPlan / buildLeadsPlan). The builder computes every number
 *      deterministically — the LLM never touched them (P1 step 3 + A3).
 *
 * Crucially the builders are REUSED, not reimplemented. For an ecom SALES
 * business the strategist chooses SALES→PURCHASE and routes to buildSalesPlan
 * unchanged → byte-identical to today's plan (golden SALES net proves it). The
 * new value is that the LLM can instead choose LEADS (→ buildLeadsPlan) or, as
 * builders land, any business model — same orchestration, no new math.
 *
 * `generateChoice` is injected (dependency injection) so the LLM call is mockable
 * in unit tests; its real behavior is validated by the T1 eval harness, not units.
 *
 * @param {object} args
 * @param {object} args.builderInput   — the per-objective builder input (assembled
 *   from working_draft + context by the caller; same shape buildSalesPlan takes)
 * @param {object} args.contextSnapshot
 * @param {object} args.economics      — { valuePerConversionCents, marginPercent, contributionBufferPct? }
 * @param {(ctx:object)=>Promise<object>} args.generateChoice — LLM call → raw choice
 * @returns {Promise<{ ok:boolean, choice?:object, structure?:object, grounding?:object, reason?:string, raw?:object }>}
 */
import { buildAvailabilityManifest } from "./buildAvailabilityManifest";
import { precomputeStrategyIndependent } from "./precomputeStrategyIndependent";
import { StrategyChoiceSchema } from "./choiceSchema";
import { postureToBufferPct } from "@/lib/ads/business/cpaPosture";
import { generateChoice as defaultGenerateChoice } from "./generateChoice";
import { legalOptionsFor, isLegalChoice } from "@/lib/ads/guardrails/legalOptions";
import { routeObjective } from "@/lib/ads/plan/routeObjective";

export async function runAdaptiveStrategist({
  builderInput,
  contextSnapshot,
  economics,
  statedIntent = null,
  priorKnowledge = null,
  productName = "this product",
  generateChoice = defaultGenerateChoice,
}) {
  // Step 1 — grounded inputs (P1 step 1: strategy-independent only).
  const manifest = buildAvailabilityManifest(contextSnapshot);
  const menu = legalOptionsFor();
  const numbers = precomputeStrategyIndependent(economics || {});

  // Step 2 — LLM strategy choice. Schema enforces A3 (no numeric slots).
  // statedIntent (the user's explicit objective/goal, when captured) lets the
  // strategist honor an explicit ask and advise on any tradeoff; null → infer
  // purely from business signals (the default).
  const raw = await generateChoice({ manifest, menu, numbers, contextSnapshot, statedIntent, priorKnowledge, productName });
  let choice;
  try {
    choice = StrategyChoiceSchema.parse(raw);
  } catch (err) {
    return { ok: false, reason: `invalid_choice: ${err.message}`, raw };
  }

  // Step 3 — legal + buildable (single Meta-validity source, A6).
  const legality = isLegalChoice(choice.objective, choice.conversion_event);
  if (!legality.legal) {
    return { ok: false, reason: legality.reason, choice };
  }

  // Step 4 — route to the per-objective builder; code computes all numbers.
  // Merge the LLM's strategic choice into the input so builders that honor it
  // (Traffic and the upcoming upper-funnel builders read optimization_event /
  // structure_approach) get the strategist's call. SALES/LEADS builders don't
  // read these keys — they compute their own event via the feasibility cascade
  // — so the spread is collision-safe and the golden path is byte-identical.
  const enrichedInput = {
    ...builderInput,
    optimization_event: choice.conversion_event,
    structure_approach: choice.structure_approach,
    audience_approach: choice.audience_approach,
    // The strategist's cost-per-sale posture sets how much margin the target CPA
    // reserves — overrides the hardcoded balanced default in builderInput. The
    // builder recomputes target_cpa from this, so the plan reflects the posture.
    // (balanced maps back to 0.30 → golden path unchanged.)
    contribution_buffer_pct: postureToBufferPct(choice.cpa_target_posture),
  };
  let structure;
  try {
    structure = routeObjective(choice.objective, enrichedInput);
  } catch (err) {
    return { ok: false, reason: `build_failed: ${err.message}`, choice };
  }

  return { ok: true, choice, structure, grounding: { manifest, menu, numbers } };
}
