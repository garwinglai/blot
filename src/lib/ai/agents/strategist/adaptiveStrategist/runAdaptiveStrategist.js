/**
 * runAdaptiveStrategist — the invert's core orchestration.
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
import { groundUpperFunnelResultCost as defaultGroundResultCost } from "./groundUpperFunnelCost";
import { projectConversionExpectedCost as defaultProjectExpectedCost } from "./projectConversionExpectedCost";
import { legalOptionsFor, isLegalChoice } from "@/lib/ads/guardrails/legalOptions";
import { routeObjective } from "@/lib/ads/plan/routeObjective";
import { guidanceVersion } from "@/playbooks/metaGuidance";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { customerValueFor } from "@/lib/ads/business/resolveRevenuePerOrder";

/**
 * Assemble the funnel-shape facts the strategist reasons over when picking the
 * objective. Deliberately facts, not a verdict: the shape of the funnel, the
 * learning-phase arithmetic at this budget, and whether a lifetime value is on
 * file. What to DO with them is the LLM's call.
 *
 * Weekly volume is computed against break-even CPA rather than a projected CPA
 * because break-even is the number that's actually known at this point. It's
 * an optimistic bound (you rarely acquire AT break-even), which keeps the block
 * from talking the strategist out of a conversion objective it could sustain.
 */
function buildFunnelFacts({ builderInput, contextSnapshot, numbers }) {
  const focused = (contextSnapshot?.business?.products || []).find(
    (p) => p.id === builderInput?.product_focus?.product_id,
  );
  const productType = builderInput?.product_focus?.product_type || focused?.product_type || null;

  const budget = builderInput?.budget || {};
  const durationDays = builderInput?.schedule?.duration_days || null;
  const dailyBudgetCents = budget.daily_budget_cents
    || (budget.lifetime_budget_cents && durationDays
      ? Math.round(budget.lifetime_budget_cents / durationDays)
      : 0);

  const breakEven = numbers?.breakEvenCpaCents || 0;
  const weeklyEventsAtBreakEven = breakEven > 0 && dailyBudgetCents > 0
    ? Math.floor((dailyBudgetCents * 7) / breakEven)
    : null;

  if (!productType && weeklyEventsAtBreakEven == null) return null;

  return {
    productType,
    dailyBudgetCents,
    weeklyEventsAtBreakEven,
    hasStatedLtv: customerValueFor({ ...focused, product_type: productType }) != null,
  };
}

export async function runAdaptiveStrategist({
  builderInput,
  contextSnapshot,
  economics,
  statedIntent = null,
  priorKnowledge = null,
  productName = "this product",
  generateChoice = defaultGenerateChoice,
  groundResultCost = defaultGroundResultCost,
  projectExpectedCost = defaultProjectExpectedCost,
}) {
  // Step 1 — grounded inputs (P1 step 1: strategy-independent only).
  const manifest = buildAvailabilityManifest(contextSnapshot);
  const menu = legalOptionsFor();
  const numbers = precomputeStrategyIndependent(economics || {});
  const funnelFacts = buildFunnelFacts({ builderInput, contextSnapshot, numbers });

  // Step 2 — LLM strategy choice. Schema enforces A3 (no numeric slots).
  // statedIntent (the user's explicit objective/goal, when captured) lets the
  // strategist honor an explicit ask and advise on any tradeoff; null → infer
  // purely from business signals (the default).
  // Perf timing (dogfood-only): the two LLM calls below run sequentially and
  // together dominate plan-build latency — this splits the WHICH.
  const tChoice = Date.now();
  const raw = await generateChoice({ manifest, menu, numbers, contextSnapshot, statedIntent, priorKnowledge, productName, funnelFacts });
  dogfoodLog(`[perf] · generateChoice ${Date.now() - tChoice}ms`);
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

  // Step 3.5 — ground the upper-funnel COST PER RESULT (the bar for objectives
  // with no sale). Runs only after the choice is known to be upper-funnel, from
  // the cited funnelEstimator (CPM + CTR), never a guess. Best-effort → null,
  // which buildUpperFunnelPlan treats as an honest "baseline TBD". Conversion
  // objectives skip this entirely (the sales budget cascade owns their CPA).
  const tGround = Date.now();
  const resultCost = await groundResultCost({
    objective: choice.objective,
    contextSnapshot,
    builderInput,
  });
  dogfoodLog(`[perf] · groundResultCost ${Date.now() - tGround}ms (upper-funnel only)`);

  // Step 3.6 — ground the EXPECTED cost per result for CONVERSION objectives
  // (Sales / Leads / App). Unlike the upper-funnel bar above (a click cost with
  // no history), a conversion has a track record: this product's own past cost
  // per sale/lead. This weighs that history against the category research and
  // lets the model reason to a single expected cost (the un-gate — the old path
  // quoted the category estimate and ignored the product's own results). Null
  // for upper-funnel / when there's no history and no research. Feeds
  // decision_context.expected_outcome, which the plan brief + ledger read.
  const tProject = Date.now();
  const expectedOutcome = await projectExpectedCost({
    objective: choice.objective,
    contextSnapshot,
    builderInput,
    priorKnowledge,
    breakEvenCpaCents: numbers.breakEvenCpaCents,
    productName,
  });
  dogfoodLog(`[perf] · projectConversionExpectedCost ${Date.now() - tProject}ms`);

  // Step 4 — route to the per-objective builder; code computes all numbers.
  // Merge the LLM's strategic choice into the input so builders that honor it
  // (Traffic and the upcoming upper-funnel builders read optimization_event /
  // structure_approach) get the strategist's call. SALES/LEADS builders don't
  // read these keys — they compute their own event via the feasibility cascade
  // — so the spread is collision-safe and the golden path is byte-identical.
  const enrichedInput = {
    ...builderInput,
    optimization_event: choice.conversion_event,
    // buildLeadsPlan reads the event under this name. Without it a Leads campaign could
    // never optimize for a signup or a subscription, whatever was decided.
    conversion_event: choice.conversion_event,
    structure_approach: choice.structure_approach,
    // The strategist's cost-per-sale posture sets how much margin the target CPA
    // reserves — overrides the hardcoded balanced default in builderInput. The
    // builder recomputes target_cpa from this, so the plan reflects the posture.
    // (balanced maps back to 0.30 → golden path unchanged.)
    contribution_buffer_pct: postureToBufferPct(choice.cpa_target_posture),
    // Upper-funnel only — the grounded cost per result the builder projects
    // weekly volume from (null on conversion objectives / when ungrounded).
    // Conversion objectives' expected cost travels via grounding.expected_outcome
    // → decision_context (the builder's economics is dropped by
    // structureToProposedPlan, so there's no builder channel to route it through).
    ...(resultCost ? { expected_cost_per_result_cents: resultCost.cents } : {}),
    // Conversion objectives: the expected cost the strategy was priced on (the economics pin on a
    // decided build) sizes the SALES/LEADS builders' learning floor and ad counts.
    ...(!resultCost && expectedOutcome?.cents > 0 ? { expected_cost_per_result_cents: expectedOutcome.cents } : {}),
    // The account currency, so the plan's persisted explanation strings read in
    // the money the advertiser actually spends.
    currency: contextSnapshot?.meta?.ad_account_currency || "USD",
  };
  let structure;
  try {
    structure = routeObjective(choice.objective, enrichedInput);
  } catch (err) {
    return { ok: false, reason: `build_failed: ${err.message}`, choice };
  }

  // grounding.result_cost carries the upper-funnel bar's confidence + source;
  // grounding.expected_outcome carries the conversion objectives' expected cost
  // per result with its provenance (which evidence the model leaned on). The
  // decision context reads both to label the plan brief + ledger.
  return {
    ok: true,
    choice,
    structure,
    grounding: {
      manifest,
      menu,
      numbers,
      result_cost: resultCost || null,
      expected_outcome: expectedOutcome || null,
      // Which Meta guidance version this choice was grounded on (dated) — so a
      // plan made on stale guidance is visible in the decision audit.
      guidance: guidanceVersion(),
    },
  };
}
