/**
 * Goal recommendation playbook — personalized campaign goal suggestions.
 * Analyzes brand kit to recommend 2-3 goals with reasoning.
 * Deterministic: no AI calls, pure business logic.
 */

import { inferBusinessModel } from "./businessModelMap";

export const PLAYBOOK_META = {
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [],
  valuesToVerify: [],
};

/** @typedef {{ goal: string, reason: string }} GoalOption */

/** Business model → default goal sets. */
const GOALS_BY_MODEL = {
  product: [
    { goal: "Drive online sales", reason: "Direct revenue from your product catalog" },
    { goal: "Get your brand in front of new customers", reason: "Expand your audience and build awareness" },
  ],
  service: [
    { goal: "Generate leads and bookings", reason: "Fill your pipeline with qualified prospects" },
    { goal: "Drive traffic to your website", reason: "Let visitors explore your services and build trust" },
  ],
  mixed: [
    { goal: "Drive online sales", reason: "Direct revenue from your product catalog" },
    { goal: "Generate leads and bookings", reason: "Fill your pipeline with qualified prospects" },
  ],
  saas: [
    { goal: "Generate sign-ups", reason: "Grow your user base at the top of funnel" },
    { goal: "Drive demo requests", reason: "Qualified leads for your sales team" },
  ],
  creator: [
    { goal: "Grow your audience", reason: "Expand reach and build a following" },
    { goal: "Drive traffic to your content or merch", reason: "Monetize your audience" },
  ],
  nonprofit: [
    { goal: "Drive donations", reason: "Turn awareness into direct support for your cause" },
    { goal: "Get your cause in front of new supporters", reason: "Expand reach and build your donor base" },
  ],
};

/**
 * Recommend 2-3 campaign goals based on brand kit data.
 * @param {Object} [brandKit]
 * @returns {GoalOption[]}
 */
export function recommendGoalOptions(brandKit) {
  const model = inferBusinessModel(brandKit);
  const base = GOALS_BY_MODEL[model] || GOALS_BY_MODEL.service;
  const goals = [...base];

  // Product-aware: if they have product images and model is product, prioritize sales
  const hasProducts = brandKit?.has_product_images || (brandKit?.assets || []).some((a) => a.asset_category === "product");
  if (model === "product" && hasProducts && !goals.some((g) => /sale/i.test(g.goal))) {
    goals.unshift({ goal: "Drive product sales", reason: "You have product images ready — let's put them to work" });
    if (goals.length > 2) goals.length = 2;
  }

  // No website: filter traffic/website goals
  const hasWebsite = Boolean(brandKit?.website_url);
  if (!hasWebsite) {
    const filtered = goals.filter((g) => !/traffic|website/i.test(g.goal));
    if (filtered.length > 0) goals.splice(0, goals.length, ...filtered);
  }

  return goals.slice(0, 2);
}

/**
 * Format goal options for prompt injection.
 * @param {GoalOption[]} goals
 * @returns {string}
 */
export function formatGoalOptionsForPrompt(goals) {
  return goals.map((g, i) => `(${i + 1}) ${g.goal} — ${g.reason}`).join(", ");
}
