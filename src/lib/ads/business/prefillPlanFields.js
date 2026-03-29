/**
 * Pre-fill deterministic plan fields from intake answers + brand kit.
 * These fields are facts (not AI-generated) and should be passed to
 * propose_plan_document exactly as computed.
 */

import { inferUserGoal, recommendObjective } from "@/playbooks/objectivePlacementPlaybook";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { computeBudgetBreakdown, parseBudgetInput } from "./budgetComputation";

const GOAL_TO_META = {
  sales: "OUTCOME_SALES",
  leads: "OUTCOME_LEADS",
  traffic: "OUTCOME_TRAFFIC",
  awareness: "OUTCOME_AWARENESS",
  engagement: "OUTCOME_ENGAGEMENT",
};

const META_TO_BLOT = {
  OUTCOME_SALES: "SALES",
  OUTCOME_LEADS: "LEADS",
  OUTCOME_TRAFFIC: "TRAFFIC",
  OUTCOME_AWARENESS: "AWARENESS",
  OUTCOME_ENGAGEMENT: "ENGAGEMENT",
};

const PRODUCT_FOCUS_BY_MODEL = {
  product: "Selected products",
  service: "Selected services",
  mixed: "Selected offerings",
  saas: "Selected products",
  creator: "Selected content",
  nonprofit: "Selected programs",
};

const DEFAULT_MARGIN_BY_MODEL = {
  product: 40,
  service: 50,
  mixed: 40,
  saas: 60,
  creator: 50,
  nonprofit: null,
};

/**
 * @param {Object} answers - Intake answers keyed by question
 * @param {Object} [brandKit] - Brand kit data
 * @returns {Object} Pre-filled fields for propose_plan_document
 */
export function prefillPlanFields(answers, brandKit) {
  const model = inferBusinessModel(brandKit);
  const goalRaw = answers.goal?.value || answers.goal?.label || "";
  const inferredGoal = inferUserGoal(goalRaw) || "leads";
  const metaObjective = GOAL_TO_META[inferredGoal] || "OUTCOME_LEADS";

  const budgetAnswer = answers.budget || {};
  let dailyCents, durationDays;

  if (budgetAnswer.dailyCents) {
    dailyCents = budgetAnswer.dailyCents;
    durationDays = budgetAnswer.durationDays || 14;
  } else if (budgetAnswer.totalCents) {
    const breakdown = computeBudgetBreakdown(budgetAnswer.totalCents);
    dailyCents = breakdown.dailyCents;
    durationDays = breakdown.durationDays;
  } else if (budgetAnswer.isCustom) {
    const parsed = parseBudgetInput(budgetAnswer.label || "");
    dailyCents = parsed.dailyCents || parsed.rawCents || 3000;
    durationDays = parsed.durationDays || 14;
  } else {
    dailyCents = 3000;
    durationDays = 14;
  }

  const defaultMargin = DEFAULT_MARGIN_BY_MODEL[model];
  let marginPercent;
  if (defaultMargin === null) {
    // Nonprofits: margin not applicable
    marginPercent = null;
  } else if (answers.margin?.products?.length) {
    marginPercent = answers.margin.averageMargin || Math.round(
      answers.margin.products.reduce((s, p) => s + (p.margin_percent || defaultMargin), 0) / answers.margin.products.length
    );
  } else if (answers.margin?.isCustom) {
    const match = answers.margin.label?.match(/(\d+)/);
    marginPercent = match ? parseInt(match[1]) : defaultMargin;
  } else {
    marginPercent = answers.margin?.value || answers.margin?.percent || defaultMargin;
  }

  const marginProducts = answers.margin?.products?.filter(p => p.price_cents > 0) || [];
  const aovCents = model === "product" && marginProducts.length > 0
    ? Math.round(marginProducts.reduce((s, p) => s + p.price_cents, 0) / marginProducts.length)
    : brandKit?.aov_cents || null;

  const industryBenchmarks = brandKit?.industry_benchmarks || null;

  // Check if budget supports the chosen objective (objective laddering)
  const rec = recommendObjective({
    userGoal: inferredGoal,
    budgetCents: dailyCents,
    aovCents,
    marginPct: marginPercent,
    industryBenchmarks,
  });
  const effectiveMetaObjective = rec.metaObjective || metaObjective;
  const blotObjective = META_TO_BLOT[effectiveMetaObjective] || "LEADS";

  const productImages = answers.products?.imageUrls || [];
  const productGroups = answers.products?.productGroups || [];
  const landingPage = answers.landing_page?.value || answers.landing_page?.label || brandKit?.website_url || "";

  const productFocus = productImages.length > 0
    ? (PRODUCT_FOCUS_BY_MODEL[model] || "Selected products")
    : goalRaw || "General business";

  // Creative status counts
  const imageStatus = answers.products?.imageStatus || {};
  const readyImages = Object.values(imageStatus).filter((s) => s === "ready").length;
  const needsWorkImages = Object.values(imageStatus).filter((s) => s === "needs_work").length;

  return {
    campaign_name: `${brandKit?.business_name || "Campaign"} — ${goalRaw || "Growth"}`,
    objective: blotObjective,
    budget_cents: dailyCents,
    budget_period: "daily",
    schedule: { duration_days: durationDays },
    audience_type: "cold",
    audience_description: brandKit?.target_audience || "Broad audience — let Meta find your best customers",
    audience_interests: [],
    product_focus: productFocus,
    product_groups: productGroups,
    product_name: answers.products?.productName || brandKit?.business_name || "Product",
    user_experience_level: "new",
    image_urls: productImages,
    image_status: { ready: readyImages, needs_work: needsWorkImages },
    landing_page: landingPage,
    margin_percent: marginPercent,
    user_goal_label: goalRaw,
    user_inferred_goal: inferredGoal,
    // Laddering info for the AI prompt
    _objectiveLaddering: rec.userFacingReason || null,
    _effectiveMetaObjective: effectiveMetaObjective,
  };
}
