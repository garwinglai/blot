/**
 * Campaign strategy playbooks — Phase B interfaces + stubs.
 * Universal campaign structure rules: tier strategy, creative mix, angles, CTAs.
 *
 * @typedef {"broad" | "broad_preferred"} TargetingStrategy
 * @typedef {"ABO" | "CBO" | "ADVANTAGE_PLUS"} CampaignBudgetType
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta Business Help Center", url: "https://www.facebook.com/business/help/", accessed: "2026-01-15" },
    { name: "Meta Andromeda", url: "https://www.facebook.com/business/help/advantage-plus", accessed: "2026-01-15" },
  ],
  valuesToVerify: ["AOV thresholds", "creative mix counts"],
};

import { BUDGET_TIERS } from "@/lib/ads/business/tiers";
import { getAnglesForFunnel, ANGLE_TYPES } from "@/lib/ads/pipeline/angles/angleTypes";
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
    broad_preferred: "broad_preferred",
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
 * Cold-start overrides from launch state and AOV.
 * Cold start → 1 broad. Low AOV → cap at 1. Tier default is now 1 (Meta-aligned).
 * @param {Object} businessProfile - From buildBusinessProfile
 * @returns {{ maxAdSets?: number, targeting?: string }|null} Overrides or null
 */
export function getColdStartOverrides(businessProfile) {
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
 * Get creative mix counts by tier (hooks, headlines, CTAs, concepts, formats to generate).
 * Andromeda-aligned: creative diversity is the primary performance lever.
 * @param {import("@/lib/ads/business/tiers").BudgetTier} tier
 * @returns {{ hooks: number, headlines: number, ctas: number, concepts: number, formats: number }}
 */
export function getCreativeMixByTier(tier) {
  const mix = {
    tier_0: { hooks: 3, headlines: 4, ctas: 2, concepts: 2, formats: 2 },
    tier_1: { hooks: 4, headlines: 5, ctas: 3, concepts: 3, formats: 3 },
    tier_2: { hooks: 5, headlines: 6, ctas: 4, concepts: 4, formats: 3 },
    tier_3: { hooks: 6, headlines: 8, ctas: 5, concepts: 5, formats: 4 },
  };
  return mix[tier] || mix.tier_1;
}

/**
 * Recommended ad concepts for campaign draft card (Phase 3).
 * Deterministic: cold start → benefit/curiosity; warm → benefit/promo; hot → promo/social proof.
 * @param {Object} params
 * @param {string} params.objective - Meta objective
 * @param {boolean} [params.isColdStart]
 * @param {string} [params.tier]
 * @returns {{ concept: string, reason: string }[]} 1–3 concepts with brief "why"
 */
export function getRecommendedAdConcepts({ objective, isColdStart, tier }) {
  const candidates = getRecommendedAngles(objective);
  const picks = [];

  if (isColdStart) {
    // Cold start: benefit and curiosity work best (Meta: build signal on broad)
    if (candidates.includes("benefit")) {
      picks.push({
        concept: ANGLE_TYPES.benefit?.name ?? "Benefit-Led",
        reason: "Fits cold start — clear value, broad appeal",
      });
    }
    if (candidates.includes("curiosity") && picks.length < 2) {
      picks.push({
        concept: ANGLE_TYPES.curiosity?.name ?? "Curiosity / Question",
        reason: "Stops scroll; good for testing cold audiences",
      });
    }
  }

  if (picks.length < 2 && candidates.includes("benefit")) {
    if (!picks.some((p) => p.concept?.includes("Benefit"))) {
      picks.push({
        concept: ANGLE_TYPES.benefit?.name ?? "Benefit-Led",
        reason: "Leads with outcome; works across funnel stages",
      });
    }
  }
  if (picks.length < 3 && candidates.includes("promo")) {
    picks.push({
      concept: ANGLE_TYPES.promo?.name ?? "Promo / Offer",
      reason: "Strong for limited-time offers and warmer audiences",
    });
  }
  if (picks.length < 3 && candidates.includes("social_proof")) {
    picks.push({
      concept: ANGLE_TYPES.social_proof?.name ?? "Social Proof",
      reason: "Reviews and testimonials build trust",
    });
  }

  return picks.slice(0, 3);
}
