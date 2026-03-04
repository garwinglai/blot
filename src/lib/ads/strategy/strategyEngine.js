/**
 * Strategy Engine — Phase B.
 * BusinessProfile + budget → StrategyPlan for campaign structure.
 *
 * @typedef {Object} StrategyPlan
 * @property {string} reasoning - Why this structure
 * @property {number} maxAdSets
 * @property {"broad" | "broad_preferred"} targetingStrategy
 * @property {"ABO" | "CBO" | "ADVANTAGE_PLUS"} campaignType
 * @property {string[]} suggestions - Tips for the approval card
 */

import {
  getMinBudgetOptionsForLearning,
} from "@/lib/ads/business/mathHelpers";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { getTierStrategy, getEcommerceOverrides } from "@/playbooks/ecommerceStrategyPlaybooks";

/**
 * Build StrategyPlan from business profile and daily budget.
 * @param {Object} businessProfile - From buildBusinessProfile
 * @param {number} [dailyBudgetCents] - Override; when omitted uses profile.budgetAmount
 * @returns {StrategyPlan}
 */
export function strategyEngine(businessProfile, dailyBudgetCents) {
  const cents = dailyBudgetCents ?? businessProfile?.budgetAmount ?? 0;
  const tier = getBudgetTier(cents);
  const tierStrategy = getTierStrategy(tier);
  const overrides = getEcommerceOverrides(businessProfile);

  const merged = overrides
    ? { ...tierStrategy, ...overrides }
    : tierStrategy;

  const reasoning = buildReasoning(tier, cents, businessProfile, merged);
  const suggestions = buildSuggestions(tier, businessProfile, merged);

  return {
    reasoning,
    user_friendly_reasoning: reasoning,
    maxAdSets: merged.maxAdSets,
    targetingStrategy: merged.targeting || "broad",
    campaignType: merged.campaignType || "ADVANTAGE_PLUS",
    suggestions,
  };
}

function buildReasoning(tier, cents, profile, strategy) {
  const budget = cents > 0 ? `$${(cents / 100).toFixed(0)}/day` : "your budget";
  const maxAudiences = strategy.maxAdSets;
  const isBroad = strategy.targeting === "broad" || strategy.targeting === "broad_preferred";

  let base = "";
  if (maxAudiences === 1 && isBroad) {
    base = `At ${budget}, one consolidated audience lets Meta find your best customers faster. Meta recommends combining ad sets to exit learning sooner.`;
  } else if (profile?.isColdStart && profile?.hasPixel === false) {
    base = `No active Meta Pixel detected -- optimizing for traffic to build conversion data. Once your pixel has enough events, we can switch to conversion optimization.`;
  } else if (maxAudiences === 1) {
    base = `At ${budget}, one audience. Consolidating helps Meta optimize delivery faster.`;
  } else {
    base = `At ${budget}, up to ${maxAudiences} audiences. Broad targeting first lets Meta learn who converts.`;
  }

  if (profile?.breakEvenROAS != null && profile?.breakEvenCPA != null) {
    const roas = profile.breakEvenROAS.toFixed(2);
    const cpa = (profile.breakEvenCPA / 100).toFixed(0);
    base += ` Break-even ROAS: ${roas} | Max CPA: $${cpa}.`;
  }
  return base;
}

function buildSuggestions(tier, profile, strategy) {
  const out = [];
  if (strategy.maxAdSets === 1) {
    out.push("Meta needs ~50 conversion events per ad set to exit learning. One consolidated ad set helps you get there faster.");
  }
  if (profile?.breakEvenCPA != null && profile.breakEvenCPA > 0) {
    const opts = getMinBudgetOptionsForLearning(profile.breakEvenCPA, 50);
    const cpaDollars = (profile.breakEvenCPA / 100).toFixed(0);
    const lines = opts.map(
      (o) => `${o.weeks}w: ~$${(o.weeklyCents / 100).toFixed(0)}/wk (~$${(o.dailyCents / 100).toFixed(0)}/day)`
    );
    out.push(
      `At break-even CPA $${cpaDollars}, 50 events required: ${lines.join(" · ")}`
    );
  }
  return out;
}
