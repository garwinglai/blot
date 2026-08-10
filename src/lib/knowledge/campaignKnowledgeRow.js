/*
 * Builds the de-identified campaign_knowledge row from a settled learning.
 *
 * Pure — every input is passed in, nothing is fetched, so the shape of what
 * leaves the account is testable in isolation. That matters more here than
 * elsewhere: this is the one row that outlives the user and is read by others.
 */
import { FINAL_ASSESSMENTS } from "@/lib/ads/business/learningAssessments";
import { redactDeep } from "./redactBrand";

// Bands, not raw budgets, so "campaigns like mine" is a matchable key. Cents.
const BUDGET_BANDS = [
  [2000, "under_20"],
  [5000, "20_50"],
  [10000, "50_100"],
  [30000, "100_300"],
  [100000, "300_1000"],
];

export function budgetBand(dailyBudgetCents) {
  if (!dailyBudgetCents || dailyBudgetCents <= 0) return null;
  for (const [ceiling, label] of BUDGET_BANDS) {
    if (dailyBudgetCents < ceiling) return label;
  }
  return "over_1000";
}

/**
 * @param {object} params
 * @param {object} params.learning — the product_learnings row about to be written
 * @param {object} params.plan — the campaign_plans row (context keys live here)
 * @param {string[]} params.brandTerms — business + product names to redact
 * @param {object[]} params.decisions — decision_log rows for this campaign
 * @returns {object|null} row, or null when the campaign is not settled evidence
 */
export function campaignKnowledgeRow({ learning, plan, brandTerms = [], decisions = [] }) {
  if (!learning || !plan) return null;
  // Provisional learnings are not evidence yet, and strangers read this table.
  if (!FINAL_ASSESSMENTS.includes(learning.blot_assessment)) return null;

  const m = learning.actual_metrics || {};
  const projected = learning.projected_metrics || {};

  return {
    source_plan_id: plan.id,

    industry: plan.source_industry || null,
    sub_niche: plan.source_sub_niche || null,
    business_model: plan.source_business_model || null,
    objective: learning.objective || null,
    country: plan.plan_data?.targeting?.country || null,
    daily_budget_band: budgetBand(learning.daily_budget_cents),

    assessment: learning.blot_assessment,
    days_with_data: m.days_with_data ?? null,

    spend_cents: m.spend_cents ?? null,
    impressions: m.impressions ?? null,
    clicks: m.clicks ?? null,
    result_type: m.result_type ?? null,
    result_count: m.result_count ?? null,
    cpa_cents: m.cpa_cents ?? null,
    roas: m.roas ?? null,
    ctr_pct: m.ctr_pct ?? null,
    cvr_pct: m.cvr_pct ?? null,
    break_even_cpa_cents: projected.break_even_cpa_cents ?? null,

    winning_angles: redactDeep(learning.winning_angles || null, brandTerms),
    losing_angles: redactDeep(learning.losing_angles || null, brandTerms),
    creative_insights: redactDeep(learning.creative_insights || null, brandTerms),

    structure: {
      ad_set_count: learning.ad_set_count ?? null,
      creative_count: learning.creative_count ?? null,
      duration_days: learning.duration_days ?? null,
      optimization_event: learning.optimization_event ?? null,
    },

    decisions: decisions.length
      ? decisions.map((d) => ({
          action_type: d.action_type || null,
          recommendation: redactDeep(d.recommendation || null, brandTerms),
          outcome: d.outcome || null,
        }))
      : null,

    settled_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}
