/**
 * Ecommerce strategy playbooks — Phase B interfaces + stubs.
 * Future: fill with researched rules for product vs service, funnel stage, etc.
 *
 * @typedef {"broad" | "broad_preferred" | "can_segment" | "full"} TargetingStrategy
 * @typedef {"ABO" | "CBO"} CampaignBudgetType
 */

import { BUDGET_TIERS } from "@/lib/ads/business/tiers";
import { getAnglesForFunnel } from "@/lib/ads/pipeline/angles/angleTypes";
import {
  HOOK_PATTERNS_BY_ANGLE,
  HEADLINE_FORMULAS,
} from "./creativePlaybooks";
import { getMetaCTAsForObjective as getMetaCTAs } from "./creativePlacementPlaybook";

/**
 * Get tier-level strategy (stub: maps directly to BUDGET_TIERS).
 * @param {import("@/lib/ads/business/tiers").BudgetTier} tier
 * @returns {{ maxAdSets: number, targeting: TargetingStrategy, campaignType: CampaignBudgetType }}
 */
export function getTierStrategy(tier) {
  const def = BUDGET_TIERS[tier] || BUDGET_TIERS.tier_0;
  const targetingMap = {
    broad: "broad",
    broad_or_interest: "can_segment",
    full: "full",
  };
  return {
    maxAdSets: def.maxAdSets,
    targeting: targetingMap[def.targeting] || "broad",
    campaignType: def.campaignType,
  };
}

/** AOV thresholds in cents. Low < $50, High > $200 */
const AOV_LOW_CENTS = 5000;
const AOV_HIGH_CENTS = 20000;

/**
 * Ecommerce-specific overrides from cold start and AOV.
 * Cold start → 1 broad. Low AOV → cap at 1. Tier default is now 1 (Meta-aligned).
 * @param {Object} businessProfile - From buildBusinessProfile
 * @returns {{ maxAdSets?: number, targeting?: string }|null} Overrides or null
 */
export function getEcommerceOverrides(businessProfile) {
  if (!businessProfile) return null;
  const isColdStart = businessProfile.isColdStart === true;
  const aovCents = businessProfile.AOV != null ? Number(businessProfile.AOV) : null;

  if (isColdStart) {
    return { maxAdSets: 1, targeting: "broad" };
  }
  if (aovCents != null && aovCents > 0 && aovCents < AOV_LOW_CENTS) {
    return { maxAdSets: 1, targeting: "broad" };
  }
  return null;
}

// ── Phase 3: Deterministic pattern lookup ────────────────────────────────────

/** Objective → funnel stage → preferred angles. */
const OBJECTIVE_TO_FUNNEL = {
  OUTCOME_AWARENESS: "cold",
  OUTCOME_ENGAGEMENT: "cold",
  OUTCOME_TRAFFIC: "warm",
  OUTCOME_LEADS: "warm",
  OUTCOME_SALES: "hot",
};

/**
 * Get recommended angles for a campaign objective.
 * @param {string} objective - Meta objective e.g. OUTCOME_SALES, OUTCOME_LEADS
 * @returns {string[]} Angle keys
 */
export function getRecommendedAngles(objective) {
  const funnelStage = OBJECTIVE_TO_FUNNEL[objective] || "warm";
  return getAnglesForFunnel(funnelStage);
}

/**
 * Get hook patterns for a given angle.
 * @param {string} angle - Angle key e.g. benefit, promo
 * @returns {string[]}
 */
export function getHookPatternsForAngle(angle) {
  return HOOK_PATTERNS_BY_ANGLE[angle] || HOOK_PATTERNS_BY_ANGLE.benefit;
}

/**
 * Get headline formulas for a given angle.
 * @param {string} angle - Angle key
 * @returns {string[]}
 */
export function getHeadlineFormulasForAngle(angle) {
  return HEADLINE_FORMULAS[angle] || HEADLINE_FORMULAS.benefit;
}

/**
 * Get CTAs for a campaign objective (Meta button types).
 * @param {string} objective - Meta objective
 * @returns {string[]} Meta CTA types e.g. SHOP_NOW, LEARN_MORE
 */
export function getCTAsForObjective(objective) {
  return getMetaCTAs(objective);
}

/**
 * Get creative mix counts by tier (hooks, headlines, CTAs to generate).
 * @param {import("@/lib/ads/business/tiers").BudgetTier} tier
 * @returns {{ hooks: number, headlines: number, ctas: number }}
 */
export function getCreativeMixByTier(tier) {
  const mix = {
    tier_0: { hooks: 2, headlines: 3, ctas: 2 },
    tier_1: { hooks: 3, headlines: 4, ctas: 3 },
    tier_2: { hooks: 4, headlines: 5, ctas: 4 },
    tier_3: { hooks: 5, headlines: 6, ctas: 5 },
  };
  return mix[tier] || mix.tier_1;
}
