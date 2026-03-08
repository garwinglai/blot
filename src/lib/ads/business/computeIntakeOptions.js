/**
 * Pre-compute curated intake options for the 5-question campaign planning flow.
 * Pure deterministic — no AI calls. Uses playbooks + brand kit data.
 */

import { recommendGoalOptions } from "@/playbooks/goalRecommendationPlaybook";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { OBJECTIVE_BUDGET_KNOWLEDGE } from "@/playbooks/objectivePlacementPlaybook";
import { computeBudgetBreakdown } from "./budgetComputation";

const GOAL_TO_OBJECTIVE = {
  "Drive online sales": "OUTCOME_SALES",
  "Drive product sales": "OUTCOME_SALES",
  "Get your brand in front of new customers": "OUTCOME_AWARENESS",
  "Generate leads and bookings": "OUTCOME_LEADS",
  "Drive traffic to your website": "OUTCOME_TRAFFIC",
  "Generate sign-ups": "OUTCOME_LEADS",
  "Drive demo requests": "OUTCOME_LEADS",
  "Grow your audience": "OUTCOME_AWARENESS",
  "Drive traffic to your content or merch": "OUTCOME_TRAFFIC",
  "Drive donations": "OUTCOME_LEADS",
  "Get your cause in front of new supporters": "OUTCOME_AWARENESS",
};

/** Budget tiers per objective, calibrated to Meta's 50-event learning rule. */
const BUDGET_OPTIONS_BY_OBJECTIVE = {
  OUTCOME_SALES: [
    { id: "sales_starter", dailyCents: 5000, durationDays: 14, label: "$50/day for 14 days ($700)", description: "Testing budget — collects initial data before Meta fully optimizes" },
    { id: "sales_growth", dailyCents: 10000, durationDays: 14, label: "$100/day for 14 days ($1,400)", description: "Recommended — enough data for Meta to start optimizing your audience", recommended: true },
    { id: "sales_scale", dailyCents: 25000, durationDays: 21, label: "$250/day for 21 days ($5,250)", description: "Full optimization — Meta exits learning phase and optimizes aggressively" },
  ],
  OUTCOME_LEADS: [
    { id: "leads_starter", dailyCents: 3000, durationDays: 14, label: "$30/day for 14 days ($420)", description: "Testing budget — limited data, slower learning" },
    { id: "leads_growth", dailyCents: 7500, durationDays: 14, label: "$75/day for 14 days ($1,050)", description: "Recommended — hits Meta's 50-event threshold for optimization", recommended: true },
    { id: "leads_scale", dailyCents: 15000, durationDays: 21, label: "$150/day for 21 days ($3,150)", description: "Aggressive testing — fast learning, multiple creative angles" },
  ],
  OUTCOME_TRAFFIC: [
    { id: "traffic_starter", dailyCents: 1500, durationDays: 7, label: "$15/day for 7 days ($105)", description: "Quick test — enough clicks for basic creative signal" },
    { id: "traffic_growth", dailyCents: 3000, durationDays: 14, label: "$30/day for 14 days ($420)", description: "Recommended — solid data for creative optimization", recommended: true },
    { id: "traffic_scale", dailyCents: 7500, durationDays: 14, label: "$75/day for 14 days ($1,050)", description: "Full creative testing with fast learning" },
  ],
};
BUDGET_OPTIONS_BY_OBJECTIVE.OUTCOME_AWARENESS = BUDGET_OPTIONS_BY_OBJECTIVE.OUTCOME_TRAFFIC;
BUDGET_OPTIONS_BY_OBJECTIVE.OUTCOME_ENGAGEMENT = BUDGET_OPTIONS_BY_OBJECTIVE.OUTCOME_TRAFFIC;

const MARGIN_OPTIONS = [
  { id: "margin_25", value: 25, label: "~25%", description: "Lower margin — food, commodities, high-volume" },
  { id: "margin_40", value: 40, label: "~40%", description: "Average margin — most products and services", recommended: true },
  { id: "margin_60", value: 60, label: "~60%", description: "Higher margin — digital, premium, consulting" },
  { id: "margin_custom", label: "Type your margin %", isCustomInput: true },
];

/** Model-aware question text. */
const PRODUCTS_QUESTION = {
  product: "Which products should we promote?",
  service: "Which services should we promote?",
  mixed: "Which products or services should we promote?",
  saas: "Which products should we promote?",
  creator: "Which content or offerings should we promote?",
  nonprofit: "Which cause or program should we highlight?",
};

const MARGIN_QUESTION = {
  product: "What's your profit margin on these products?",
  service: "What's your profit margin on these services?",
  mixed: "What's your profit margin?",
  saas: "What's your profit margin on these products?",
  creator: "What's your profit margin?",
  nonprofit: null, // Skip margin for nonprofits
};

/**
 * Compute curated options for all 5 intake questions.
 * @param {Object} [brandKit] - User's brand kit data
 * @param {Array} [assets] - User's uploaded assets
 * @returns {Object} Intake options keyed by question
 */
export function computeIntakeOptions(brandKit, assets = []) {
  const businessModel = inferBusinessModel(brandKit);

  const goalOptions = [
    ...recommendGoalOptions(brandKit).map((g, i) => ({
      id: `goal_${i}`,
      label: g.goal,
      description: g.reason,
      objectiveKey: GOAL_TO_OBJECTIVE[g.goal] || "OUTCOME_LEADS",
    })),
    { id: "goal_custom", label: "Type your own goal", isCustomInput: true },
  ];

  const IMAGE_EXTS = /\.(jpe?g|png|gif|webp|avif|svg|bmp|tiff?)$/i;
  const productImages = (assets || [])
    .filter((a) => a.url && (a.file_type === "image" || a.mime_type?.startsWith("image/") || IMAGE_EXTS.test(a.url)))
    .map((a) => ({ id: a.id, url: a.url, name: a.file_name || a.name || "Product", price_cents: a.price_cents ?? null, margin_percent: a.margin_percent ?? null }));

  const websiteUrl = brandKit?.website_url;
  const landingPageOptions = [
    ...(websiteUrl ? [{ id: "lp_website", label: websiteUrl, description: "Your main website" }] : []),
    { id: "lp_custom", label: "Type a URL", isCustomInput: true, isUrlInput: true },
  ];

  const marginQuestion = businessModel in MARGIN_QUESTION
    ? MARGIN_QUESTION[businessModel]
    : MARGIN_QUESTION.product;

  return {
    goal: { question: "What's your main goal for this campaign?", options: goalOptions },
    budget: { question: "What's your budget for this campaign?", optionsByObjective: BUDGET_OPTIONS_BY_OBJECTIVE },
    products: { question: PRODUCTS_QUESTION[businessModel] || PRODUCTS_QUESTION.product, type: "image_grid", images: productImages },
    landing_page: { question: "Where should we send ad traffic?", options: landingPageOptions },
    margin: marginQuestion ? { question: marginQuestion, options: MARGIN_OPTIONS } : null,
    businessModel,
  };
}

/** Map a goal option label to its Meta objective key. */
export function goalToObjective(goalLabel) {
  return GOAL_TO_OBJECTIVE[goalLabel] || "OUTCOME_LEADS";
}
