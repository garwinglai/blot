/**
 * The campaign strategy, as an agency would hand it over: the budget, the
 * goal, the phases, who we are aiming at, the angles we are testing, the
 * benchmarks we are measured against, and how it gets watched. Every one of
 * those is already on plan_data or the cohort draft.
 *
 * Pure readers, so nothing on the page is invented.
 */

import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { readCommitment } from "@/lib/ads/plan/planCommitment";
import { readTestReach, readPhaseDetail } from "@/lib/ads/plan/readTestReach";
import {
  BENCHMARK_BETTER, BENCHMARK_PLAIN,
} from "@/lib/ads/plan/planPageCopy";

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const positive = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };
const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * ⚠️ Keyed on the normalized objective, not the raw field. `plan_data.objective`
 * ("LEADS") and `plan_data.campaigns[0].objective` ("OUTCOME_LEADS") are two
 * spellings of one value on one row; keying on either alone blanks the Goal
 * line on some plans. normalizeToBlotObjective handles both spellings.
 */
const OBJECTIVE_GOAL = {
  SALES: "drive sales",
  LEADS: "bring in leads",
  TRAFFIC: "send traffic",
  AWARENESS: "build awareness",
  ENGAGEMENT: "drive engagement",
  APP_PROMOTION: "drive app installs",
};

/** What Meta is told to optimise for, in the owner's words rather than the API's. */
const EVENT_PLAIN = {
  PURCHASE: "completed purchases",
  LEAD: "lead signups",
  COMPLETE_REGISTRATION: "signups",
  ADD_TO_CART: "add to carts",
  INITIATED_CHECKOUT: "started checkouts",
  LANDING_PAGE_VIEW: "landing page views",
  LINK_CLICK: "link clicks",
  SUBSCRIBE: "paid subscriptions",
};

/** Awareness stated as a person in a situation, never as the ladder's label. */
const AWARENESS_PLAIN = {
  unaware: "people who do not yet know they have this problem",
  problem_aware: "people who feel the problem but do not know a solution like this exists",
  solution_aware: "people already looking for a solution like this and comparing the options",
  product_aware: "people who already know you and have not bought yet",
  most_aware: "people ready to buy, waiting on a reason to act now",
};

/**
 * What ONE result of this campaign is called, in the owner's words.
 *
 * ⚠️ Read off `result_basis`, never off a field name. The projected counts
 * live on `plan_level.sales_low` / `sales_high` even for a lead-gen campaign
 * (legacy per-sale wording over a per-result number), so trusting the key
 * would print "10 to 23 sales" on a lead plan.
 */
export function readResultNoun(planData) {
  const po = planData?.hypothesis?.projected_outcomes || {};
  const ue = planData?.hypothesis?.expected_unit_economics || {};
  const basis = text(po.result_basis) || text(ue.result_basis);
  if (basis === "lead") return "lead";
  if (basis === "install") return "install";
  return "sale";
}

/** The headline facts, the ones an owner checks first. */
export function readStrategyFacts(planData, product) {
  const objective = normalizeToBlotObjective(
    text(planData?.objective) || text(planData?.campaigns?.[0]?.objective),
  );
  const event = text(planData?.optimization_event)
    || text(planData?.campaigns?.[0]?.ad_sets?.[0]?.optimization_event);
  const po = planData?.hypothesis?.projected_outcomes || {};
  const dailyBudgetCents = positive(planData?.daily_budget_cents) ?? positive(planData?.budget_cents);
  const durationDays = positive(planData?.schedule?.duration_days);
  return {
    dailyBudgetCents,
    durationDays,
    // The projection's own total when it has one. Otherwise the budget run for the
    // length of the flight, which is what the plan commits to spending.
    totalSpendCents: positive(po.plan_level?.total_spend_cents)
      ?? (dailyBudgetCents && durationDays ? dailyBudgetCents * durationDays : null),
    objective,
    goal: OBJECTIVE_GOAL[objective] || null,
    productName: text(product?.title) || text(planData?.product_focus?.name),
    optimizationEvent: event,
    optimizationPlain: event ? (EVENT_PLAIN[event] || event.toLowerCase().replace(/_/g, " ")) : null,
    /**
     * ⚠️ `plan_level.sales_low` / `sales_high` DELIBERATELY DO NOT LEAVE THIS FUNCTION.
     * They were the panel's headline ("9 to 24 leads") while `commitment` said 15 and the
     * plan's own `duration_why` said "around 15". One question, three numbers, one page.
     * readPlanGoal derives the single figure from the spend and the goal on screen; the
     * projected range survives there as a spread, never as a rival headline.
     */
    resultNoun: readResultNoun(planData),
  };
}

/**
 * The roadmap, in phases.
 *
 * Phases are derived from the campaign's actual funded flight, never an
 * assumed arc — inventing a three-month roadmap over a two-week flight would
 * describe a campaign that doesn't exist. Boundaries come from
 * `game_plan.checkpoints`; the learning review ends the test phase, the
 * strategy decision ends the read phase.
 *
 * `checkpoints` are every day Blot committed to looking, in day order, each tagged
 * with the phase it falls in so the table can carry the phase colour.
 */
export function readRoadmap(planData) {
  const days = positive(planData?.schedule?.duration_days);
  if (!days) return null;

  const checkpoints = (Array.isArray(planData?.game_plan?.checkpoints) ? planData.game_plan.checkpoints : [])
    .filter((c) => positive(c?.day) && positive(c.day) <= days);
  const dayOf = (type) => checkpoints.find((c) => c.type === type)?.day || null;

  const learningRead = dayOf("learning_review") || Math.min(7, Math.round(days / 2));
  const decision = dayOf("strategy_decision") || days;
  const reach = readTestReach(planData);

  const phases = [
    {
      key: "test",
      from: 1,
      to: learningRead,
      title: "Test the angles",
      detail: "Every angle runs side by side on the same budget. Nothing is judged yet while Meta works out who responds.",
    },
    {
      key: "read",
      from: learningRead,
      to: decision,
      /**
       * ⚠️ THIS PHASE MAY NOT PROMISE A CUT THE DATA WILL NOT SUPPORT. Both lines were
       * hardcoded and printed on every plan: live plan 01c06d32 was told "Angles clearly
       * behind are stopped" at day 7 while its own numbers give 7 results per angle
       * against the 25 a call takes, putting the real decision 108 days out. readTestReach
       * is the one place that question is answered; see it before changing this.
       */
      title: reach && !reach.reachesCall ? "Read the cost" : "Read results and cut",
      detail: readPhaseDetail(reach),
    },
  ];

  if (decision < days) {
    phases.push({
      key: "scale",
      from: decision,
      to: days,
      title: reach && !reach.reachesCall ? "Decide what to keep" : "Back the winners",
      detail: reach && !reach.reachesCall
        ? "Whatever the cost per result has settled at decides whether this keeps running, runs wider, or stops."
        : "Budget steps up on what proved out while cost per result holds. New ads build on the winning angle.",
    });
  }

  /**
   * ⚠️ THE CHECKPOINT LIST IS NOT RETURNED ANY MORE. It drew a table promising "Day 7
   * first read, Day 14 decision", which nothing performs — monitoring is opt-in and on
   * the owner's cadence. `readPlanMilestones` answers the question that table was
   * reaching for, from the budget rather than the calendar. The days are still read
   * above, because marking where the arc turns is what they are genuinely good for.
   */
  return { durationDays: days, phases };
}

/** The angles actually being tested, off the cohort draft. */
export function readAngles(creatives) {
  const rows = Array.isArray(creatives) ? creatives : [];
  const byLabel = new Map();
  for (const c of rows) {
    const label = text(c?.angle?.label);
    if (!label) continue;
    // ⚠️ AN ANGLE CARRIES 1..N ADS, and the count is the point of showing them as a list: two
    // ads behind one argument and one behind another is a different test from one each. The
    // first creative wins the descriptive fields; every creative sharing the label adds to the
    // count. See project_angle_is_an_argument.
    const seen = byLabel.get(label);
    if (seen) { seen.adCount += 1; continue; }
    byLabel.set(label, {
      label,
      adCount: 1,
      hook: text(c?.angle?.hook),
      buyerReason: text(c?.angle?.buyer_reason),
      awareness: text(c?.angle?.awareness),
    });
  }
  return [...byLabel.values()];
}

/** Who the ads are written for, in plain words. Falls back to the angles' own stage. */
export function readAudience(planData, angles) {
  const stage = text(planData?.awareness)
    || text(planData?.awareness_level)
    || angles.map((a) => a.awareness).find(Boolean)
    || null;
  return stage ? { stage, plain: AWARENESS_PLAIN[stage] || null } : null;
}

/**
 * The industry standards this campaign is graded against.
 *
 * ⚠️ THE BREAK-EVEN LEFT THIS TABLE. It used to ride as a note under the cost-per-result
 * row — the number deciding whether the campaign can work at all, in small grey type
 * below the fold, while the top of the page headlined a lead count. PlanGoal states it
 * where the decision is made. What stays here is what the INDUSTRY pays, which is a
 * different question and reads fine as a table.
 */
/**
 * Which measures matter, per objective, in the order an operator asks them: what the
 * campaign is judged on first, then the funnel above it, then what the traffic costs.
 *
 * ⚠️ THIS WAS ONE FIXED LIST AND IT PUT THE WRONG NUMBERS ON THE PAGE. `expected_bands`
 * is a PRODUCT-level catalog (resolveExpectedBands caches it on the product, deliberately
 * objective-agnostic), so a traffic campaign for a SaaS carried *signup rate*, *return on
 * ad spend* and *customer lifetime value* — three things a campaign optimising for clicks
 * cannot produce. Live on plan 3d6b92ef. The catalog is right; choosing from it is this
 * function's job.
 *
 * Landing-page-view rate earns its place on TRAFFIC (where arriving IS the result) and
 * nowhere else, where it is a diagnostic rather than a target. Hook and hold rate are
 * video-only, so they appear only for AWARENESS, where watching is the point.
 */
const BENCHMARK_ORDER = {
  SALES: ["roas", "purchase", "atc", "click", "cpm", "cpc"],
  LEADS: ["signup", "signup_to_paid", "click", "cpm", "cpc"],
  TRAFFIC: ["cpc", "click", "lpv", "cpm", "frequency"],
  AWARENESS: ["cpm", "frequency", "hook", "hold_rate"],
  ENGAGEMENT: ["cpm", "click", "frequency"],
};
// An imported campaign can carry an objective we cannot place. Falling back to the
// conversion set shows something defensible rather than an empty section.
const BENCHMARK_FALLBACK = BENCHMARK_ORDER.SALES;

export function readBenchmarks(planData) {
  const h = planData?.hypothesis || {};
  const bands = Array.isArray(h.expected_bands) ? h.expected_bands : [];
  const byMetric = new Map(bands.map((b) => [b?.metric, b]));

  const objective = normalizeToBlotObjective(
    text(planData?.objective) || text(planData?.campaigns?.[0]?.objective),
  );
  const rows = (BENCHMARK_ORDER[objective] || BENCHMARK_FALLBACK)
    .map((m) => byMetric.get(m))
    .filter((b) => b && b.low != null && b.high != null)
    .map((b) => ({
      key: b.metric,
      label: BENCHMARK_PLAIN[b.metric] || text(b.display_name) || b.metric,
      low: b.low,
      high: b.high,
      unit: text(b.unit) || "count",
      better: BENCHMARK_BETTER[b.metric] || null,
      sourceCount: num(b.source?.cited_sources?.length) ?? num(b.data_volume?.sources),
      /**
       * Whether this measure can only ever be reported with a working pixel.
       *
       * ⚠️ IT COMES OFF THE BAND'S OWN `requires`, NOT A LIST HERE. resolveExpectedBands
       * already records what each band depends on (`pixel_installed`, `capi_recommended`,
       * `pixel_emq_*`), so a second list of "which metrics need the pixel" would be a copy
       * that drifts the moment a band's requirements change. On a leads plan this marks
       * signup, signup-to-paid and landing-page views; on sales, purchase, add-to-cart and
       * return on ad spend. Those are exactly the rows that stay blank forever on an
       * account whose pixel never fired.
       */
      needsPixel: Array.isArray(b.requires) && b.requires.includes("pixel_installed"),
    }));

  return {
    rows,
    resultNoun: readResultNoun(planData),
    projectedCostLowCents: positive(h.projected_outcomes?.projected_cpa_range_cents?.low),
    projectedCostHighCents: positive(h.projected_outcomes?.projected_cpa_range_cents?.high),
  };
}

/** True when there is enough of a plan on this row to render a strategy at all. */
export function hasStrategy(planData) {
  if (!planData) return false;
  return !!(readStrategyFacts(planData, null).dailyBudgetCents || readRoadmap(planData));
}
