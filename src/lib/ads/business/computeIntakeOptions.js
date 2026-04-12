/**
 * Pre-compute curated intake options for the 5-question campaign planning flow.
 * Pure deterministic — no AI calls. Uses playbooks + brand kit data.
 */

import { recommendGoalOptions } from "@/playbooks/goalRecommendationPlaybook";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { OBJECTIVE_BUDGET_KNOWLEDGE } from "@/playbooks/objectivePlacementPlaybook";
import { computeBudgetBreakdown } from "./budgetComputation";
import { buildPersonalizedBudgetOptions } from "./personalizedBudgetOptions";


/** Budget tiers per objective, calibrated to the 50-event learning rule. */
const BUDGET_OPTIONS_BY_OBJECTIVE = {
  OUTCOME_SALES: [
    { id: "sales_starter", dailyCents: 5000, durationDays: 14, label: "$50/day for 14 days ($700)", description: "Below the 50-purchase mark, but enough to test which creatives resonate" },
    { id: "sales_growth", dailyCents: 10000, durationDays: 14, label: "$100/day for 14 days ($1,400)", description: "Builds data steadily over 2 weeks so the algorithm can start optimizing", recommended: true },
    { id: "sales_scale", dailyCents: 25000, durationDays: 21, label: "$250/day for 21 days ($5,250)", description: "Hits 50 purchases per week — the algorithm fully optimizes for your best customers" },
  ],
  OUTCOME_LEADS: [
    { id: "leads_starter", dailyCents: 3000, durationDays: 14, label: "$30/day for 14 days ($420)", description: "Below the 50-lead mark, but enough for initial signals" },
    { id: "leads_growth", dailyCents: 7500, durationDays: 14, label: "$75/day for 14 days ($1,050)", description: "Hits 50 leads per week — the algorithm can start finding your best audience", recommended: true },
    { id: "leads_scale", dailyCents: 15000, durationDays: 21, label: "$150/day for 21 days ($3,150)", description: "Well above the threshold — faster learning and room for creative testing" },
  ],
  OUTCOME_TRAFFIC: [
    { id: "traffic_starter", dailyCents: 1500, durationDays: 7, label: "$15/day for 7 days ($105)", description: "Easily hits 50 clicks — enough to test which creatives work" },
    { id: "traffic_growth", dailyCents: 3000, durationDays: 14, label: "$30/day for 14 days ($420)", description: "Strong click volume for the algorithm to optimize your audience", recommended: true },
    { id: "traffic_scale", dailyCents: 7500, durationDays: 14, label: "$75/day for 14 days ($1,050)", description: "High volume — fast learning across multiple creative angles" },
  ],
};
BUDGET_OPTIONS_BY_OBJECTIVE.OUTCOME_AWARENESS = BUDGET_OPTIONS_BY_OBJECTIVE.OUTCOME_TRAFFIC;
BUDGET_OPTIONS_BY_OBJECTIVE.OUTCOME_ENGAGEMENT = BUDGET_OPTIONS_BY_OBJECTIVE.OUTCOME_TRAFFIC;

const MARGIN_OPTIONS = [
  { id: "margin_25", value: 25, label: "About 25%", description: "Lower margin, food, commodities, high-volume" },
  { id: "margin_40", value: 40, label: "About 40%", description: "Average margin, most products and services", recommended: true },
  { id: "margin_60", value: 60, label: "About 60%", description: "Higher margin, digital, premium, consulting" },
  { id: "margin_custom", label: "Type your margin %", isCustomInput: true },
];

/** Model-aware question text. */
const PRODUCTS_QUESTION = {
  product: "Which product should we promote?",
  service: "Which services should we promote?",
  mixed: "Which products or services should we promote?",
  saas: "Which product should we promote?",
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
 * @param {{ amountCents: number, period: string }} [extractedBudget] - Budget from user message
 * @returns {Object} Intake options keyed by question
 */
export function computeIntakeOptions(brandKit, assets = [], extractedBudget = null) {
  const businessModel = inferBusinessModel(brandKit);

  const { topPicks, remaining } = recommendGoalOptions(brandKit);
  const goalOptions = [
    ...topPicks.map((g, i) => ({ id: `goal_${i}`, ...g })),
    ...(remaining.length > 0 ? [{
      id: "goal_more",
      label: "More objectives",
      isDropdown: true,
      dropdownOptions: remaining.map((g, i) => ({ id: `goal_more_${i}`, ...g })),
    }] : []),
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

  // Build personalized budget options when user stated a budget, else use static tiers
  let budgetByObjective = BUDGET_OPTIONS_BY_OBJECTIVE;
  if (extractedBudget) {
    budgetByObjective = {};
    for (const objKey of Object.keys(BUDGET_OPTIONS_BY_OBJECTIVE)) {
      const { options } = buildPersonalizedBudgetOptions(extractedBudget, objKey, businessModel);
      budgetByObjective[objKey] = options;
    }
  }

  // Pipe 50-event knowledge to the UI so the budget card can explain the math
  const explainerByObjective = {};
  for (const [objKey, knowledge] of Object.entries(OBJECTIVE_BUDGET_KNOWLEDGE.byObjective || {})) {
    explainerByObjective[objKey] = {
      eventType: knowledge.eventType,
      eventsNeeded: knowledge.eventsNeeded,
      costPerEventCents: knowledge.typicalCostPerEventCents,
      minDailyCents: knowledge.minDailyCentsForLearning,
    };
  }

  return {
    goal: { question: "What's your main goal for this campaign?", options: goalOptions },
    budget: { question: "What's your budget for this campaign?", optionsByObjective: budgetByObjective, explainerByObjective },
    products: { question: PRODUCTS_QUESTION[businessModel] || PRODUCTS_QUESTION.product, type: "image_grid", images: productImages },
    landing_page: { question: "Where should we send ad traffic?", options: landingPageOptions },
    margin: marginQuestion ? { question: marginQuestion, options: MARGIN_OPTIONS } : null,
    businessModel,
    industryCategory: brandKit?.industry || null,
    recommendations: {
      suggestedObjective: topPicks[0]?.objectiveKey || "OUTCOME_SALES",
    },
  };
}

