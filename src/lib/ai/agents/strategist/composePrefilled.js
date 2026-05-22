/**
 * Compose `prefilled` payload for `proposePlanDocument` from the strategist's
 * working_draft + context_snapshot.
 *
 * Two responsibilities:
 *   1. SAC fields end-to-end so regulated industries push correctly.
 *   2. v5 hypothesis + audience.ad_sets sourced from the cascade
 *      (`workingDraft.blot_decisions.budget_recommendation`) so the plan
 *      brief's "Projected outcomes" section has data to render.
 *
 * Numbers in `hypothesis.expected_funnel_bands` + `hypothesis.projected_outcomes`
 * come from the SAME cascade that already drove the budget card the user saw
 * upstream (LLM `funnel_estimator` for new accounts, past-data aggregation for
 * users with Meta history, point-CPA sources for product/network learnings).
 * No deterministic playbook fallback when the cascade declines — the founder
 * sees an explainer card instead of fabricated bands.
 */

import { resolveSac } from "./sacResolver";
import { normalizeProjectionToBands, bandsFromUnified } from "@/lib/ads/plan/v5/normalizeProjectionToBands";
import { buildHypothesis } from "@/lib/ads/plan/v5/buildHypothesis";
import { buildAudienceAdSets } from "@/lib/ads/plan/v5/buildAudienceAdSets";
import { computeAdSetCount } from "@/lib/ads/business/computeAdSetCount";
import { AUDIENCE_ROLE_MULTIPLIERS } from "@/playbooks/funnelBenchmarkPlaybook";
import { resolveRevenuePerOrder } from "@/lib/ads/business/resolveRevenuePerOrder";
import { toDailyCents } from "@/lib/utils/budget";

/**
 * @param {{
 *   workingDraft: Object,
 *   contextSnapshot: Object,
 *   brandKit?: Object,
 *   businessProfile?: Object,
 * }} args
 * @returns {Object} prefilled payload with SAC + v5 hypothesis + audience
 */
export function composePrefilledFromWorkingDraft({ workingDraft, contextSnapshot, brandKit, businessProfile }) {
  const ui = workingDraft?.user_inputs || {};
  const cs = contextSnapshot || {};
  const bd = workingDraft?.blot_decisions || {};

  const businessName = cs.business?.name || brandKit?.business_name || null;
  const industryLabel = cs.business?.industry || brandKit?.industry || null;
  const businessModel = cs.business?.business_model || brandKit?.business_model || null;

  // AOV + margin cascade — same shape as fusedEmitPlanDocument so the brief
  // and the budget card see identical numbers.
  //
  // AOV: product-level cascade only (override → product.aov_cents → product.price_cents).
  // No fall-back to brand-wide or account-wide AOV — those are weighted catalog
  // averages that distort per-product break-even math (a $10 gift card in a
  // $1000-AOV catalog would get 100× revenue inflation). See
  // src/lib/ads/business/resolveRevenuePerOrder.js + the matching warning in
  // src/lib/ai/agents/strategist/resolvers.js:effectiveAov.
  const product = ui.product_id_choice
    ? (cs.business?.products || []).find(
        (p) => p.id === ui.product_id_choice || p.shopify_product_id === ui.product_id_choice,
      ) || null
    : null;
  const resolvedAov = resolveRevenuePerOrder({
    override: ui.aov_override_cents ? { cents: ui.aov_override_cents } : null,
    product,
  });
  const aovCents = resolvedAov?.cents ?? null;
  const aovSource = resolvedAov?.source ?? null;
  const marginPct = ui.margin_override_pct
    ?? product?.margin_pct
    ?? cs.business?.margin_pct
    ?? brandKit?.profit_margin_percent
    ?? null;

  // Budget + duration so plan-level rollup can compute total spend → sales →
  // contribution. Lifetime/weekly/monthly are normalized to daily here, then
  // multiplied by duration downstream — same convention as toDailyCents.
  const budgetIntent = ui.budget_intent || {};
  const durationDays = ui.schedule_intent?.duration_days
    ?? budgetIntent.duration_days
    ?? null;
  const dailyBudgetCents = budgetIntent.amount_cents
    ? toDailyCents(budgetIntent.amount_cents, budgetIntent.period || "daily", durationDays || 14)
    : null;

  // SAC — recompute every emit; user may have changed sub_niche between turns.
  const sac = resolveSac(industryLabel, ui.sub_niche_choice);

  // v5 hypothesis + audience built from the cascade-resolved budget rec.
  const budgetRec = bd.budget_recommendation || null;
  const unified = normalizeProjectionToBands(budgetRec, {
    aovCents, marginPercent: marginPct, dailyBudgetCents, durationDays,
  });
  const hypothesis = buildV5Hypothesis({
    unified, aovCents, marginPercent: marginPct,
    dailyBudgetCents, durationDays, industryLabel,
  });
  const audience = buildV5Audience({
    unified, dailyBudgetCents, durationDays,
    constraintRegime: sac.regime,
    customerListChoice: ui.customer_list_choice,
    audiences: cs.meta?.audiences || [],
    geo: ui.geo_intent || null,
    cohort: cs.business?.cohort || null,
    targetCpaCents: budgetRec?.target_cpa_cents || hypothesis.target_cpa_band?.point_estimate_cents || null,
  });

  const sourceInputsSnapshot = {
    industry: industryLabel,
    sub_niche: ui.sub_niche_choice || null,
    business_model: businessModel,
    aov_cents: aovCents,
    aov_source: aovSource,
    margin_percent: marginPct,
    pixel_id: ui.pixel_id_choice || cs.meta?.pixel_id || null,
    snapshotted_at: new Date().toISOString(),
  };

  // LLM-articulated plan + decision_context (the strategist's structured
  // output). proposePlanDocument prefers proposed_plan over the deterministic
  // structure builder so push.js sees the LLM's delivery_type, advantage_audience,
  // and excluded_custom_audiences.
  const proposedPlan = bd.proposed_plan || null;
  const decisionContext = bd.decision_context || null;
  const proposedPlanMeta = bd.proposed_plan_meta || null;

  return {
    // Stamp v5 here so proposePlanDocument's isV5 gate fires. The override
    // in fusedEmitPlanDocument is now redundant.
    plan_version: "5.0",
    built_at: new Date().toISOString(),

    // SAC enforcement
    constraint_regime: sac.regime,
    special_ad_categories: sac.categories,

    source_inputs_snapshot: sourceInputsSnapshot,

    business_model: businessModel,
    business_name: businessName,

    // v5 hypothesis + audience for the projected-outcomes section
    hypothesis,
    audience,

    // LLM strategist outputs
    proposed_plan: proposedPlan,
    decision_context: decisionContext,
    proposed_plan_meta: proposedPlanMeta,
  };
}

/**
 * Build the v5 hypothesis object. Reuses `buildHypothesis` for the
 * deterministic computed economics (target_cpa_band, profitability_verdict,
 * expected_unit_economics, seasonality_note) but REPLACES the deterministic
 * `expected_funnel_bands` with the cascade-sourced version, and adds the
 * founder-view `projected_outcomes` payload alongside.
 *
 * When the cascade declined, `expected_funnel_bands` is empty and
 * `projected_outcomes` is null — the brief renders an explainer card.
 */
function buildV5Hypothesis({
  unified, aovCents, marginPercent,
  dailyBudgetCents, durationDays, industryLabel,
}) {
  const launchDate = new Date().toISOString();

  // Pass cascade-sourced mid CPM/CTR/CVR into buildHypothesis so the
  // deterministic profitability_verdict computes against the same numbers
  // the founder will see, not playbook defaults that disagree.
  const cpmCents = unified?.cpm_range?.mid ?? null;
  const ctrPct = unified?.ctr_range?.mid ?? null;
  const cvrPct = unified?.cvr_range?.mid ?? null;

  const base = buildHypothesis({
    aovCents, marginPercent,
    cpmCents, ctrPct, cvrPct,
    dailyBudgetCents, durationDays,
    industry: industryLabel,
    launchDate,
  });

  return {
    ...base,
    // Replace deterministic playbook bands with cascade-sourced ones.
    expected_funnel_bands: bandsFromUnified(unified, { dailyBudgetCents, durationDays }),
    // New founder-view payload — primary source of truth for the
    // "Projected outcomes" section in PlanBriefV5.
    projected_outcomes: unified || null,
  };
}

/**
 * Build the v5 audience.ad_sets[] from the cascade-sourced ranges.
 * Per-ad-set bands apply AUDIENCE_ROLE_MULTIPLIERS to the LLM base so
 * retargeting ad sets get realistically-higher CTR/CVR expectations than
 * cold prospecting (preserves analyzer accuracy across roles).
 */
function buildV5Audience({
  unified, dailyBudgetCents, durationDays,
  constraintRegime, customerListChoice, audiences, geo,
  cohort, targetCpaCents,
}) {
  // Mirror computeAdSetCount inputs from cohort + budget — same gate
  // prefillPlanFields uses for the bulk-intake path.
  const adSetDecision = computeAdSetCount({
    cohortRepeatRate: cohort?.repeat_rate ?? null,
    cohortSize: cohort?.size ?? null,
    cohortMatchCount: cohort?.match_count ?? null,
    dailyBudgetCents: dailyBudgetCents || 0,
    targetCpaCents: targetCpaCents || 0,
    launchDate: new Date().toISOString(),
    durationDays: durationDays || null,
  });

  const customerListAudiences = (() => {
    if (!customerListChoice || customerListChoice === "cold_prospecting") return null;
    const row = (audiences || []).find((a) => a.id === customerListChoice);
    if (!row) return null;
    return {
      past_customers_audience_id: row.past_customers_audience_id || row.id,
      lookalike_audience_id: row.lookalike_audience_id || null,
    };
  })();

  return {
    ad_sets: buildAudienceAdSets({
      adSetCount: adSetDecision.count,
      dailyBudgetCents: dailyBudgetCents || 0,
      geo,
      customerListAudiences,
      optimizationEvent: "PURCHASE",
      expectedFunnelBands: bandsFromUnified(unified, { dailyBudgetCents, durationDays }),
      buildBandsForRole: unified
        ? (role) => bandsFromUnifiedForRole(unified, role, { dailyBudgetCents, durationDays })
        : null,
      constraintRegime,
    }),
  };
}

/**
 * Apply role-specific multipliers to the unified ranges, then convert to
 * the legacy per-stage bands shape. Multipliers come from the existing
 * playbook so the analyzer evaluates retargeting ad sets against
 * retargeting baselines instead of prospecting baselines.
 *
 * Returns [] when unified has no per-stage ranges (point-CPA sources).
 */
function bandsFromUnifiedForRole(unified, role, { dailyBudgetCents, durationDays }) {
  if (!unified?.cpm_range && !unified?.ctr_range && !unified?.cvr_range) return [];
  const mult = AUDIENCE_ROLE_MULTIPLIERS[role] || AUDIENCE_ROLE_MULTIPLIERS.prospecting;
  const adjusted = {
    ...unified,
    cpm_range: unified.cpm_range && {
      low: Math.round(unified.cpm_range.low * mult.cpm),
      mid: Math.round(unified.cpm_range.mid * mult.cpm),
      high: Math.round(unified.cpm_range.high * mult.cpm),
    },
    ctr_range: unified.ctr_range && {
      low: unified.ctr_range.low * mult.ctr,
      mid: unified.ctr_range.mid * mult.ctr,
      high: unified.ctr_range.high * mult.ctr,
    },
    cvr_range: unified.cvr_range && {
      low: unified.cvr_range.low * mult.cvr,
      mid: unified.cvr_range.mid * mult.cvr,
      high: unified.cvr_range.high * mult.cvr,
    },
  };
  return bandsFromUnified(adjusted, { dailyBudgetCents, durationDays });
}
