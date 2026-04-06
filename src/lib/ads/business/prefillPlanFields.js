/**
 * Pre-fill deterministic plan fields from intake answers + brand kit.
 * These fields are facts (not AI-generated) and should be passed to
 * propose_plan_document exactly as computed.
 *
 * SHOPIFY DATA BOUNDARIES
 * Safe to use from Shopify/brandKit:
 *   - product price, margin, discount patterns: YES
 *   - business_name, website_url, industry: YES
 *   - target_audience: YES
 *
 * NOT safe to attribute to Meta (never use for plan fields):
 *   - AOV from Shopify (orders include organic, email, social, etc.)
 *   - Conversion rate from Shopify (all traffic, not Meta-specific)
 *   - Sales volume from Shopify (no channel attribution)
 * Pixel data is the source of truth for Meta ad performance.
 */

import { inferUserGoal } from "@/playbooks/objectivePlacementPlaybook";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { computeBudgetBreakdown, parseBudgetInput } from "./budgetComputation";
import { computePhasedPlan } from "@/playbooks/budgetPacingPlaybook";
import { getSeasonalMultiplier } from "@/playbooks/seasonalityMultipliers";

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
  let dailyCents, durationDays, budgetPeriod, totalBudgetCents;

  if (budgetAnswer.budgetType === "lifetime" && budgetAnswer.totalBudgetCents) {
    // New lifetime path from redesigned budget step
    totalBudgetCents = budgetAnswer.totalBudgetCents;
    dailyCents = budgetAnswer.dailyCents || Math.round(totalBudgetCents / (budgetAnswer.durationDays || 14));
    durationDays = budgetAnswer.durationDays || 14;
    budgetPeriod = "lifetime";
  } else if (budgetAnswer.dailyCents) {
    dailyCents = budgetAnswer.dailyCents;
    durationDays = budgetAnswer.durationDays || 14;
    totalBudgetCents = dailyCents * durationDays;
    budgetPeriod = "daily";
  } else if (budgetAnswer.totalCents) {
    const breakdown = computeBudgetBreakdown(budgetAnswer.totalCents);
    dailyCents = breakdown.dailyCents;
    durationDays = breakdown.durationDays;
    totalBudgetCents = budgetAnswer.totalCents;
    budgetPeriod = "daily";
  } else if (budgetAnswer.isCustom) {
    const parsed = parseBudgetInput(budgetAnswer.label || "");
    dailyCents = parsed.dailyCents || parsed.rawCents || 3000;
    durationDays = parsed.durationDays || 14;
    totalBudgetCents = dailyCents * durationDays;
    budgetPeriod = "daily";
  } else {
    dailyCents = 3000;
    durationDays = 14;
    totalBudgetCents = dailyCents * durationDays;
    budgetPeriod = "daily";
  }

  const phasedPlan = computePhasedPlan({
    totalBudgetCents,
    objectiveKey: metaObjective,
    marginPercent: DEFAULT_MARGIN_BY_MODEL[model],
    priceCents: answers.margin?.products?.[0]?.price_cents || null,
    industryCategory: brandKit?.industry || null,
  });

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
  // WARNING: brandKit.aov_cents may include non-Meta channels.
  // Used for rough break-even estimates only, not as a Meta performance target.
  // Pixel-based CPA is preferred when available.
  const aovCents = model === "product" && marginProducts.length > 0
    ? Math.round(marginProducts.reduce((s, p) => s + p.price_cents, 0) / marginProducts.length)
    : brandKit?.aov_cents || null;

  const industryBenchmarks = brandKit?.industry_benchmarks || null;

  // Use the user's chosen objective directly — don't silently downgrade.
  // The viability warning handles budget misalignment with recommendations.
  const blotObjective = META_TO_BLOT[metaObjective] || "LEADS";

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

  const isLifetime = budgetPeriod === "lifetime";

  return {
    campaign_name: `${brandKit?.business_name || "Campaign"} — ${goalRaw || "Growth"}`,
    objective: blotObjective,
    budget_cents: isLifetime ? totalBudgetCents : dailyCents,
    budget_period: budgetPeriod,
    schedule: {
      duration_days: durationDays,
      ...(isLifetime && {
        start_date: new Date().toISOString().split("T")[0],
        end_date: new Date(Date.now() + durationDays * 86400000).toISOString().split("T")[0],
      }),
    },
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
    optimization_event: answers.optimizationEvent || null,
    budget_pacing: {
      userRequestedBudget: totalBudgetCents,
      phase1DailyCents: phasedPlan?.phase1?.dailyCents || dailyCents,
      phase1DurationDays: phasedPlan?.phase1?.durationDays || 7,
      scenario: phasedPlan?.scenario || "flat",
      seasonalMultiplier: getSeasonalMultiplier(brandKit?.industry),
      cpaSource: "industry_benchmark",
    },
  };
}
