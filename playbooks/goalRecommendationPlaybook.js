/**
 * Goal recommendation playbook — personalized campaign goal suggestions.
 * Anchored to Meta's 5 campaign objectives. Each business model gets
 * 2 top picks shown directly + remaining objectives in a "More" dropdown.
 * Deterministic: no AI calls, pure business logic.
 */

import { inferBusinessModel } from "./businessModelMap";

export const PLAYBOOK_META = {
  lastReviewed: "2026-03-29",
  nextReviewDue: "2026-06-29",
  sources: [
    { name: "Meta Campaign Objectives", url: "https://www.facebook.com/business/help/1438417719786914", accessed: "2026-03-29" },
  ],
  valuesToVerify: [],
};

/** Canonical Meta objective definitions — single source of truth. */
export const META_OBJECTIVES = {
  OUTCOME_SALES: { label: "Sales", description: "Meta finds people most likely to purchase on your site" },
  OUTCOME_LEADS: { label: "Leads", description: "Meta finds people most likely to submit a form or sign up" },
  OUTCOME_TRAFFIC: { label: "Traffic", description: "Meta sends the most link clicks to your site at lowest cost" },
  OUTCOME_AWARENESS: { label: "Awareness", description: "Meta shows your ads to the maximum number of people" },
  OUTCOME_ENGAGEMENT: { label: "Engagement", description: "Meta optimizes for likes, comments, shares, and video views" },
};

/** All objective keys in display order. */
export const ALL_OBJECTIVE_KEYS = Object.keys(META_OBJECTIVES);

/**
 * Business model → ordered objective recommendations.
 * First 2 = top picks shown directly. Rest go in "More objectives" dropdown.
 */
const RECOMMENDED_BY_MODEL = {
  product: ["OUTCOME_SALES", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS"],
  service: ["OUTCOME_LEADS", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"],
  mixed: ["OUTCOME_SALES", "OUTCOME_LEADS", "OUTCOME_TRAFFIC"],
  saas: ["OUTCOME_LEADS", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS"],
  creator: ["OUTCOME_ENGAGEMENT", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS"],
  nonprofit: ["OUTCOME_LEADS", "OUTCOME_AWARENESS"],
};

/** Model-specific friendly labels (override generic "Sales", "Leads", etc.). */
const MODEL_GOAL_LABELS = {
  product: { OUTCOME_SALES: "Drive online sales", OUTCOME_TRAFFIC: "Drive traffic to your store" },
  service: { OUTCOME_LEADS: "Generate leads and bookings", OUTCOME_ENGAGEMENT: "Build social proof" },
  mixed: { OUTCOME_SALES: "Drive online sales", OUTCOME_LEADS: "Generate leads and bookings" },
  saas: { OUTCOME_LEADS: "Generate sign-ups and demos" },
  creator: { OUTCOME_ENGAGEMENT: "Grow your audience engagement", OUTCOME_TRAFFIC: "Drive traffic to your content" },
  nonprofit: { OUTCOME_LEADS: "Drive donations and support", OUTCOME_AWARENESS: "Spread awareness for your cause" },
};

function buildOption(objectiveKey, labels, recommended = false) {
  const meta = META_OBJECTIVES[objectiveKey];
  return {
    objectiveKey,
    label: labels[objectiveKey] || meta.label,
    description: meta.description,
    tag: meta.label,
    ...(recommended ? { recommended: true } : {}),
  };
}

/**
 * Recommend campaign goals based on brand kit data.
 * Returns top 2 picks + remaining objectives for the "More" dropdown.
 * @param {Object} [brandKit]
 * @returns {{ topPicks: Array, remaining: Array }}
 */
export function recommendGoalOptions(brandKit) {
  const model = inferBusinessModel(brandKit);
  const ordered = RECOMMENDED_BY_MODEL[model] || RECOMMENDED_BY_MODEL.service;
  const labels = MODEL_GOAL_LABELS[model] || {};

  // No website: swap out traffic-based top picks
  const hasWebsite = Boolean(brandKit?.website_url);
  let topKeys = ordered.slice(0, 2);
  if (!hasWebsite) {
    topKeys = topKeys.filter((k) => k !== "OUTCOME_TRAFFIC");
    // Backfill from remaining ordered keys
    for (const k of ordered.slice(2)) {
      if (topKeys.length >= 2) break;
      if (k !== "OUTCOME_TRAFFIC") topKeys.push(k);
    }
  }

  const topPicks = topKeys.map((key, i) => buildOption(key, labels, i === 0));

  // Remaining = all objectives not in topPicks
  const topSet = new Set(topKeys);
  const remaining = ALL_OBJECTIVE_KEYS
    .filter((key) => !topSet.has(key))
    .map((key) => buildOption(key, labels));

  return { topPicks, remaining };
}
