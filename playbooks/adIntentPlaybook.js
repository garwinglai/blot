/**
 * Ad intent playbook — what message approach should ads take?
 *
 * Research-backed. Cross-referenced from:
 * - Ogilvy: Confessions of an Advertising Man — benefit-led headlines, specificity.
 * - Hormozi: $100M Offers, $100M Leads — value equation, Grand Slam (promo + value + guarantee).
 * - Eugene Schwartz: Breakthrough Advertising — desires, emotion, logic.
 * - Demand Curve / Neal O'Grady: 10 Ways to Hook People — curiosity, value, credibility, fear, identity.
 * - Meta: Creative best practices — primary text clarity, test variations.
 * - Industry: Socialeum, Social Proof Selling — urgency, social proof, problem-solution.
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "David Ogilvy — Confessions", url: "https://en.wikipedia.org/wiki/Confessions_of_an_Advertising_Man", accessed: "2026-01-15" },
    { name: "Alex Hormozi — $100M Offers", url: "https://www.acquisition.com", accessed: "2026-01-15" },
    { name: "Eugene Schwartz — Breakthrough Advertising", url: "https://en.wikipedia.org/wiki/Breakthrough_Advertising", accessed: "2026-01-15" },
    { name: "Demand Curve / Neal O'Grady", url: "https://www.demandcurve.com", accessed: "2025-12-15" },
  ],
  valuesToVerify: [],
};

import { ANGLE_TYPES } from "@/lib/ads/pipeline/angles/angleTypes";
import { getRecommendedAngles } from "./campaignStrategyPlaybooks";

/** Objective → funnel stage (aligned with campaignStrategyPlaybooks). */
const OBJECTIVE_TO_FUNNEL_MAP = {
  OUTCOME_AWARENESS: "cold",
  OUTCOME_ENGAGEMENT: "cold",
  OUTCOME_TRAFFIC: "warm",
  OUTCOME_LEADS: "warm",
  OUTCOME_SALES: "hot",
};

/** Ad intent options: ordered by effectiveness (top = most effective for Meta/DR). */
export const AD_INTENT_OPTIONS = [
  {
    id: "benefit",
    label: "Value-based",
    tooltip: "Lead with transformation and outcomes.",
    angle_id: "benefit",
    funnel_stages: ["cold", "warm"],
  },
  {
    id: "social_proof",
    label: "Social Proof",
    tooltip: "Lead with reviews, testimonials, or user counts.",
    angle_id: "social_proof",
    funnel_stages: ["warm", "hot"],
  },
  {
    id: "pain",
    label: "Pain / Problem",
    tooltip: "Amplify the problem or pain before introducing your solution.",
    angle_id: "pain",
    funnel_stages: ["cold", "warm"],
  },
  {
    id: "curiosity",
    label: "Curiosity-driven",
    tooltip: "Lead with questions or curiosity gaps.",
    angle_id: "curiosity",
    funnel_stages: ["cold"],
  },
  {
    id: "promo",
    label: "Offer-focused",
    tooltip: "Lead with discounts, urgency, or scarcity.",
    angle_id: "promo",
    funnel_stages: ["warm", "hot"],
  },
  {
    id: "lifestyle",
    label: "Lifestyle / Aspirational",
    tooltip: "Lead with identity or end-state.",
    angle_id: "lifestyle",
    funnel_stages: ["cold", "warm"],
  },
  {
    id: "authority",
    label: "Authority / Trust",
    tooltip: "Lead with expertise, certifications, or press.",
    angle_id: "authority",
    funnel_stages: ["warm", "hot"],
  },
  {
    id: "comparison",
    label: "Comparison",
    tooltip: "Lead with old vs new or us vs them.",
    angle_id: "comparison",
    funnel_stages: ["cold", "warm"],
  },
  {
    id: "stat_driven",
    label: "Data / Results",
    tooltip: "Lead with stats or proof.",
    angle_id: "stat_driven",
    funnel_stages: ["cold", "warm"],
  },
];

/**
 * Recommend ad intent based on objective and cold start.
 * Cold start → benefit or curiosity (broad appeal, stop scroll).
 * Warm/hot sales → promo or social proof.
 *
 * @param {Object} params
 * @param {boolean} [params.isColdStart]
 * @param {string} [params.objective] - Meta objective
 * @param {string} [params.tier]
 * @returns {{ level: string, label: string, reason: string }}
 */
export function recommendAdIntent({ isColdStart, objective, tier }) {
  const candidates = getRecommendedAngles(objective || "OUTCOME_LEADS");
  const funnelStage = OBJECTIVE_TO_FUNNEL_MAP[objective] || "warm";
  const availableForFunnel = AD_INTENT_OPTIONS.filter((o) => o.funnel_stages.includes(funnelStage));
  const pickFromAvailable = (preferred) => {
    if (preferred && availableForFunnel.some((o) => o.id === preferred)) return preferred;
    const first = candidates.find((c) => availableForFunnel.some((o) => o.id === c));
    return first || availableForFunnel[0]?.id || "benefit";
  };
  const toLabel = (id) => AD_INTENT_OPTIONS.find((o) => o.id === id)?.label ?? ANGLE_TYPES[id]?.name ?? id;

  if (isColdStart) {
    const level = pickFromAvailable(candidates.includes("benefit") ? "benefit" : "curiosity");
    return {
      level,
      label: toLabel(level),
      reason: "Cold start — value-based or curiosity-driven messaging tests well on Meta",
    };
  }

  if (funnelStage === "hot" && candidates.includes("promo")) {
    const level = pickFromAvailable("promo");
    return {
      level,
      label: toLabel(level),
      reason: "Sales objective — offer-focused messaging converts warm audiences",
    };
  }

  const level = pickFromAvailable("benefit");
  return {
    level,
    label: toLabel(level),
    reason: "Value-based messaging works across funnel stages",
  };
}

/** All intents for UI. Shows all options holistically — user choice drives angle. */
export function getIntentOptions(objective = null) {
  const opts = [...AD_INTENT_OPTIONS];

  return opts.map((o) => ({
    id: o.id,
    label: o.label,
    sendValue: o.angle_id,
    tooltip: o.tooltip,
  }));
}
