/**
 * Translate LLM-articulated plan output into the plan_data JSONB shape
 * consumed by getCampaignsFromPlan + push.js.
 *
 * Why a translator: the LLM output schema is opinionated about explicit field
 * names (delivery_type, advantage_audience, etc.). The plan_data shape is the
 * legacy contract push.js reads from. This module keeps them decoupled — the
 * LLM schema can evolve without breaking push.js, and vice versa.
 *
 * The translation is mostly a 1:1 field map with two enrichments:
 *   1. Derive `structure_type` from `delivery_type` for legacy consumers
 *   2. Compose ad_set names if LLM didn't (defensive)
 */

/**
 * @param {Object} llmPlan - PlanOutputSchema-conforming output from llmPlanGenerator
 * @param {Object} ctx - { workingDraft, contextSnapshot, decisionContext, computeBudgetRec }
 * @returns {Object} plan_data JSONB
 */
export function llmPlanToPlanData(llmPlan, ctx = {}) {
  if (!llmPlan || !Array.isArray(llmPlan.campaigns)) {
    return null;
  }

  const { workingDraft, contextSnapshot, decisionContext, computeBudgetRec } = ctx;
  const product = chosenProductFromContext(workingDraft, contextSnapshot);

  // Derive plan-level totals from sum of campaign budgets
  const totalDailyCents = llmPlan.campaigns.reduce((acc, c) => {
    return c.budget_period === "daily" ? acc + (c.budget_cents || 0) : acc;
  }, 0);

  const planData = {
    plan_version: "5.0",
    built_at: new Date().toISOString(),

    objective: llmPlan.campaigns[0]?.objective || "OUTCOME_SALES",
    constraint_regime: workingDraft?.blot_decisions?.sac_state?.regime || "standard",
    special_ad_categories: llmPlan.campaigns[0]?.special_ad_categories || [],

    // Multi-campaign normalized — getCampaignsFromPlan reads this directly
    campaigns: llmPlan.campaigns.map(translateCampaign),

    // Plan-level economics + thresholds (filled from decision_context, NOT LLM)
    target_cpa_cents: decisionContext?.recommendation?.primary_path?.target_cpa_cents
      ?? computeBudgetRec?.target_cpa_cents
      ?? null,
    break_even_cpa_cents: decisionContext?.recommendation?.primary_path?.break_even_cpa_cents
      ?? computeBudgetRec?.break_even_cpa_cents
      ?? null,
    expected_cpa_cents: decisionContext?.recommendation?.primary_path?.expected_outcome?.projected_cpa_cents
      ?? computeBudgetRec?.projected_cpa_cents
      ?? null,
    expected_cpa_confidence: decisionContext?.recommendation?.primary_path?.expected_outcome?.confidence
      ?? computeBudgetRec?.projected_confidence
      ?? null,
    expected_cpa_source: decisionContext?.recommendation?.primary_path?.expected_outcome?.source
      ?? null,

    // Daily total (legacy consumers)
    daily_budget_cents: totalDailyCents > 0 ? totalDailyCents : (workingDraft?.user_inputs?.budget_intent?.amount_cents ?? null),
    budget_cents: totalDailyCents > 0 ? totalDailyCents : (workingDraft?.user_inputs?.budget_intent?.amount_cents ?? null),
    budget_period: workingDraft?.user_inputs?.budget_intent?.period || "daily",

    // Schedule (legacy field name)
    schedule: workingDraft?.user_inputs?.budget_intent?.start_date || workingDraft?.user_inputs?.budget_intent?.duration_days
      ? {
          start_date: workingDraft.user_inputs.budget_intent.start_date || null,
          duration_days: workingDraft.user_inputs.budget_intent.duration_days || null,
        }
      : null,

    // Cosmetic v5 fields
    hypothesis_bet: llmPlan.hypothesis_bet || null,
    restraint_reasons: llmPlan.restraint_reasons || [],

    // Decision log — LLM articulator's audit trail PLUS Blot's deterministic reasoning
    decision_log: [
      ...(llmPlan.decision_log || []),
      ...(decisionContext?.recommendation?.restraint_reasons || []).map((r) => ({
        key: "restraint",
        choice: `not_doing: ${r.not_doing}`,
        considered: [],
        reason: r.reason,
        source: "decision_context",
      })),
    ],

    // Source product (for downstream creative pipeline)
    product_focus: product
      ? {
          id: product.id,
          name: product.name || product.title || null,
          aov_cents: product.aov_cents,
          margin_pct: product.margin_pct,
          landing_url: product.landing_page_url || product.product_url || null,
        }
      : null,

    // Sub-niche (SAC industries)
    sub_niche: workingDraft?.user_inputs?.sub_niche_choice || null,

    audit: {
      created_at: new Date().toISOString(),
      generated_by: "llm_plan_articulator",
    },
  };

  return planData;
}

/**
 * Translate one LLM campaign → plan_data campaign entry.
 * Maps delivery_type to legacy structure_type for getCampaignsFromPlan.
 */
function translateCampaign(campaign) {
  const isAsc = campaign.delivery_type === "ADVANTAGE_PLUS_SHOPPING";
  return {
    purpose: campaign.purpose,
    campaign_role: campaign.campaign_role,
    structure_type: isAsc ? "ADVANTAGE_PLUS" : "MANUAL",
    delivery_type: campaign.delivery_type,
    catalog_id: campaign.catalog_id || null,
    objective: campaign.objective,
    budget_pct: campaign.budget_pct_of_plan,
    budget_cents: campaign.budget_cents,
    budget_period: campaign.budget_period,
    budget_level: campaign.budget_level,
    special_ad_categories: campaign.special_ad_categories || [],
    ad_sets: (campaign.ad_sets || []).map(translateAdSet),
  };
}

/**
 * Translate one LLM ad set → plan_data ad_set entry.
 * Most fields are 1:1; targeting object is reshaped to the structure
 * push.js expects (advantage_audience boolean, excluded_custom_audiences array).
 */
function translateAdSet(adset, idx) {
  const targeting = {
    countries: adset.targeting?.geo?.countries || ["US"],
    regions: adset.targeting?.geo?.regions || [],
    age_min: adset.targeting?.age?.min ?? 18,
    age_max: adset.targeting?.age?.max ?? 65,
    advantage_audience: adset.targeting?.advantage_audience === true,
    custom_audiences: (adset.targeting?.custom_audiences || []).map((a) => ({ id: a.audience_id })),
    excluded_custom_audiences: (adset.targeting?.excluded_custom_audiences || []).map((a) => ({
      id: a.audience_id,
    })),
    interests: adset.targeting?.interests || [],
  };

  return {
    name: adset.name,
    role: adset.audience_role || "cold",
    audience_type: adset.audience_role || "cold",
    ad_set_id_local: `local_${adset.audience_role || "cold"}_${idx}`,
    targeting,
    optimization_event: adset.optimization_event,
    billing_event: adset.billing_event || "IMPRESSIONS",
    bid_strategy: adset.bid_strategy || "LOWEST_COST_WITHOUT_CAP",
    bid_amount_cents: adset.bid_amount_cents || null,
    budget_split_pct: adset.budget_split_pct,
    budget_cents: adset.budget_cents,
    start_time: adset.start_time || null,
    end_time: adset.end_time || null,
    creative_brief: adset.creative_brief || null,
    kill_rules: adset.kill_rules || null,
    refresh_cadence_days: adset.refresh_cadence_days || null,
    // Legacy field name expected by push.js
    exclude_existing_customers: (adset.targeting?.excluded_custom_audiences || []).length > 0,
  };
}

function chosenProductFromContext(workingDraft, contextSnapshot) {
  const productId = workingDraft?.user_inputs?.product_id_choice;
  if (!productId) return null;
  return (contextSnapshot?.business?.products || []).find((p) => p.id === productId) || null;
}
