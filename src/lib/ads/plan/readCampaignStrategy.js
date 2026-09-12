/**
 * The campaign strategy, as an agency would hand it over.
 *
 * ## ⚠️ THIS REPLACED A DIAGNOSTIC REPORT, AND THAT WAS THE WRONG DOCUMENT
 *
 * The first version of this page led with a profitability verdict, a value chain, a
 * grid of learning-phase dots and a list of things Blot declined to do. All of it was
 * true and none of it was a plan. The owner's read: "it's horrible... this page is the
 * campaign strategy. It should tell the user what the strategy is, a laid out plan for
 * the user. Not all the nonsense that's on the page right now."
 *
 * What an owner wants after someone audits their brand and researches their market is
 * a roadmap: the budget, the goal, the phases, who we are aiming at, the angles we are
 * testing, the benchmarks we are measured against, and how it gets watched. Every one
 * of those is already on plan_data or the cohort draft. Diagnosis belongs in chat, at
 * the moment it changes a decision — not on the page the plan lives on.
 *
 * Pure readers, so nothing on the page is invented.
 */

import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { deriveWatchConditions } from "@/lib/ads/plan/watchConditions";

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const positive = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };
const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * ⚠️ KEYED ON THE NORMALIZED OBJECTIVE, NOT THE RAW FIELD. `plan_data.objective` is
 * "LEADS" on a live plan while `plan_data.campaigns[0].objective` is "OUTCOME_LEADS"
 * — two spellings of one value, in one row. A map keyed on either alone renders a
 * blank Goal line on half the plans in the table, and a test fixture that picks the
 * convenient spelling never sees it. normalizeToBlotObjective is the codebase's own
 * answer to this and handles the legacy spellings too.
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
 * ⚠️ READ OFF `result_basis`, NEVER OFF A FIELD NAME. The projected counts live on
 * `plan_level.sales_low` / `sales_high` even when the campaign buys leads — legacy
 * per-sale wording over a per-result number, the same drift this codebase has fixed
 * in the watch conditions and the unit economics. Trusting the key would print
 * "10 to 23 sales" on a lead-gen plan.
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
  return {
    dailyBudgetCents: positive(planData?.daily_budget_cents) ?? positive(planData?.budget_cents),
    durationDays: positive(planData?.schedule?.duration_days),
    totalSpendCents: positive(po.plan_level?.total_spend_cents),
    objective,
    goal: OBJECTIVE_GOAL[objective] || null,
    productName: text(product?.title) || text(planData?.product_focus?.name),
    optimizationEvent: event,
    optimizationPlain: event ? (EVENT_PLAIN[event] || event.toLowerCase().replace(/_/g, " ")) : null,
    // What the budget is expected to buy. The single most-asked question about any
    // plan, and it was on the row all along with nothing rendering it.
    expectedResultsLow: positive(po.plan_level?.sales_low),
    expectedResultsHigh: positive(po.plan_level?.sales_high),
    resultNoun: readResultNoun(planData),
    projectionIsEstimate: text(po.confidence) === "low",
  };
}

/**
 * The roadmap, in phases.
 *
 * ⚠️ DERIVED FROM THE REAL FLIGHT, NEVER A HOUSE 90 DAYS. The phases are what the
 * campaign is actually funded and scheduled to do. Inventing a three-month arc over a
 * fourteen-day flight would be a plan for a campaign that does not exist, which is the
 * same class of error as pricing an option nobody costed.
 *
 * Phase boundaries come from `game_plan.checkpoints`, which already carries the days
 * Blot committed to looking. The learning review ends the test phase; the strategy
 * decision ends the read phase.
 */
export function readRoadmap(planData) {
  const days = positive(planData?.schedule?.duration_days);
  if (!days) return null;

  const checkpoints = (Array.isArray(planData?.game_plan?.checkpoints) ? planData.game_plan.checkpoints : [])
    .filter((c) => positive(c?.day) && positive(c.day) <= days);
  const dayOf = (type) => checkpoints.find((c) => c.type === type)?.day || null;

  const learningRead = dayOf("learning_review") || Math.min(7, Math.round(days / 2));
  const decision = dayOf("strategy_decision") || days;

  const phases = [
    {
      key: "test",
      from: 1,
      to: learningRead,
      title: "Test the angles",
      detail: "Every angle runs against the same audience on the same budget. Nothing is judged yet: Meta is still working out who responds, and a winner called this early is usually noise.",
    },
    {
      key: "read",
      from: learningRead,
      to: decision,
      title: "Read the results and cut",
      detail: "The first honest read on cost per result. Angles that are clearly behind get stopped, and the budget they were spending moves to the ones that are working.",
    },
  ];

  if (decision < days) {
    phases.push({
      key: "scale",
      from: decision,
      to: days,
      title: "Back the winners",
      detail: "Budget goes up on what proved out, in steps, watching that cost per result holds as it climbs. New creative gets built against the winning angle rather than starting over.",
    });
  }

  return { durationDays: days, phases };
}

/** The angles actually being tested, off the cohort draft. */
export function readAngles(creatives) {
  const rows = Array.isArray(creatives) ? creatives : [];
  const seen = new Set();
  const out = [];
  for (const c of rows) {
    const label = text(c?.angle?.label);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push({
      label,
      hook: text(c?.angle?.hook),
      buyerReason: text(c?.angle?.buyer_reason),
      awareness: text(c?.angle?.awareness),
    });
  }
  return out;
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
 * ⚠️ THE COST PER RESULT ROW CARRIES THE BREAK-EVEN, NOT JUST THE BENCHMARK. What the
 * industry pays is interesting; what this business can afford to pay is the number
 * that decides whether the campaign continues.
 */
// Scanned in the order an operator asks the questions: what does a result cost, what
// comes back, are they clicking, are they converting, and what is the traffic costing.
// Hook rate and landing-page-view rate are deliberately absent: the first is video-only
// and the second is a diagnostic, not a target anyone sets out to hit.
const BENCHMARK_ORDER = ["roas", "click", "signup", "purchase", "cpm", "cpc"];

export function readBenchmarks(planData) {
  const h = planData?.hypothesis || {};
  const bands = Array.isArray(h.expected_bands) ? h.expected_bands : [];
  const byMetric = new Map(bands.map((b) => [b?.metric, b]));
  const ue = h.expected_unit_economics || {};

  const rows = BENCHMARK_ORDER
    .map((m) => byMetric.get(m))
    .filter((b) => b && b.low != null && b.high != null)
    .map((b) => ({
      key: b.metric,
      label: text(b.display_name) || b.metric,
      low: b.low,
      high: b.high,
      unit: text(b.unit) || "count",
      sourceCount: num(b.source?.cited_sources?.length) ?? num(b.data_volume?.sources),
    }));

  return {
    rows,
    resultNoun: readResultNoun(planData),
    projectedCostLowCents: positive(h.projected_outcomes?.projected_cpa_range_cents?.low),
    projectedCostHighCents: positive(h.projected_outcomes?.projected_cpa_range_cents?.high),
    breakEvenPerResultCents: positive(ue.break_even_per_result_cents),
  };
}

/**
 * The conditions the daily monitor will actually fire on.
 *
 * ⚠️ THE PAGE MAY NOT PROMISE A WATCH THAT DOES NOT RUN, so this hands the plan
 * straight to `deriveWatchConditions` — the same function `/api/cron/monitor-campaign-plans`
 * evaluates. It lives here rather than in the component because picking these fields
 * off `plan_data` is plan-shape knowledge, and every other reader on this page keeps
 * that knowledge in one file.
 *
 * A missing input costs the section, never the page.
 */
export function readWatchConditions(planData) {
  if (!planData) return [];
  const h = planData.hypothesis || {};
  const mid = h.projected_outcomes?.projected_cpa_range_cents?.mid ?? null;
  try {
    return deriveWatchConditions({
      objective: planData.objective || planData.campaigns?.[0]?.objective || null,
      breakEvenCpaCents: h.expected_unit_economics?.break_even_per_result_cents ?? null,
      expectedCostPerResultCents: mid,
      projectedCpaCents: mid,
      dailyBudgetCents: planData.daily_budget_cents ?? null,
      durationDays: planData.schedule?.duration_days ?? null,
    }) || [];
  } catch {
    return [];
  }
}

/** True when there is enough of a plan on this row to render a strategy at all. */
export function hasStrategy(planData) {
  if (!planData) return false;
  return !!(readStrategyFacts(planData, null).dailyBudgetCents || readRoadmap(planData));
}
