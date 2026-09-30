import { getAdSets } from "./adSetAccessors";
import { campaignScheduleSummary } from "./scheduleSummary";

/**
 * What the Campaign budget section shows, read from a plan-shaped object.
 *
 * ⚠️ ONE READ FOR THE DRAFT AND THE LIVE CAMPAIGN. The draft passes its plan_data;
 * the Setup tab passes planShapeFromLive's conversion of the Meta campaign. Setup
 * used to derive the same values itself (its own schedule rollup, a hardcoded
 * bid cap), and every derivation done twice is one that can disagree. The daily
 * amount and duration are the caller's, because the draft resolves them through
 * pickBudgetContext and a live campaign reads them straight off Meta.
 */
export function campaignBudgetValues(planData, { dailyCents = null, durationDays = null } = {}) {
  const pd = planData || {};
  const campaign = pd.campaigns?.[0] || {};
  const adSets = getAdSets(pd);
  const period = pd.budget_period === "lifetime" || pd.budget_period === "total" ? "lifetime" : "daily";
  return {
    budgetLevel: campaign.budget_level || pd.budget_level || "campaign",
    adSetCount: adSets.length,
    adSetTotalCents: adSets.reduce((sum, a) => sum + (Number(a?.budget_cents) || 0), 0),
    budgetSharing: campaign.adset_budget_sharing ?? pd.adset_budget_sharing ?? false,
    period,
    dailyCents: dailyCents ?? pd.daily_budget_cents ?? null,
    lifetimeCents: pd.lifetime_budget_cents ?? (period === "lifetime" ? pd.budget_cents : null) ?? null,
    durationDays,
    // The rollup, not the plan's own field: Meta derives a campaign's dates from its
    // ad sets, and says "Varies" when they disagree.
    scheduleSummary: campaignScheduleSummary(pd, adSets),
    budgetSchedules: pd.budget_schedules,
    bidStrategy: campaign.bid_strategy || "LOWEST_COST_WITHOUT_CAP",
    bidCapCents: campaign.bid_amount_cents ?? null,
    spendCapCents: campaign.spend_cap_cents ?? pd.spend_cap_cents ?? null,
  };
}
