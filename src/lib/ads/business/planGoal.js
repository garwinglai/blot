/**
 * The two numbers a campaign is planned and judged on. Made once, here, and carried everywhere.
 *
 *   EXPECTED  what this budget realistically buys: the priced cost per result (the owner's own
 *             figure, their past campaigns weighed against the benchmark, or the benchmark)
 *   GOAL      what Blot aims for: the cheapest cost a readable past campaign of this kind
 *             actually paid, else the good end of the benchmark range. Where a profit line is
 *             known (a sale's margin, or the owner's close rate on leads) the goal is never worse
 *             than break-even, so it aims to make money. When break-even sits below what the
 *             market has shown, the market's good end rides along as `goal.realistic`: both are
 *             true, and which way to close the gap (price, order value, angles, audiences) is
 *             Blot's call from the results, never a rule here.
 *
 * ⚠️ THERE USED TO BE SIX. The strategy's goal, the pipeline's target (price x margin x 0.7), its
 * break-even, the commitment's break-even, the projection, and the analyzer's own economics.
 * Nothing read the others, a budget edit re-priced two of them, and the report drew one per SALE
 * as the "goal" on a leads campaign. One function, one pair.
 *
 * Volume is sized from EXPECTED, because that is what the money buys. The goal only sets the bar.
 * Break-even from a close rate or lifetime value is a side check, never a bar. Pure.
 */
import { projectResultsAtGoal, resultsPerCost } from "./projectResultsAtGoal";
import { intendedEventType, THIN_CONVERSIONS } from "./pastEvidence";
import { roundCostCents } from "./mathHelpers";

const pos = (v) => (Number.isFinite(v) && v > 0 ? roundCostCents(v) : null);
const ratio = (num, den) => (num && den ? Math.round((num / den) * 100) / 100 : null);

/** Where the expected cost came from, in the basis words the plan already speaks. */
const EXPECTED_BASIS = { owner_reported: "owner_stated", own_history: "past_campaigns", blend: "past_campaigns" };

/** Past campaigns whose results carry over only in part (cost to reach, clicks) cannot price a result. */
const PARTIAL_ROLES = new Set(["cpm_only", "cpm_ctr_only"]);

/**
 * The cheapest cost per result a readable past campaign of this kind actually paid.
 * ⚠️ One campaign's own figure, never an average: two campaigns blended describe neither.
 */
export function bestProvenCost(used, objective) {
  const event = intendedEventType(objective);
  // ⚠️ No conversion event (traffic, awareness, engagement) means no past cost to match, NOT "any
  // past cost": an unfiltered list handed a past cost per LEAD to a traffic goal.
  if (!event) return null;
  const costs = (Array.isArray(used) ? used : [])
    .filter((u) => !PARTIAL_ROLES.has(u?.role) && !u?.killed_in_learning && u?.product_match !== "different_product")
    .filter((u) => u.event_type === event && u.conversions >= THIN_CONVERSIONS)
    .map((u) => pos(u.cost_per_result_cents))
    .filter(Boolean);
  return costs.length ? Math.min(...costs) : null;
}

/**
 * @param {Object} args
 * @param {string} args.objective           SALES / LEADS / TRAFFIC / …
 * @param {Object} args.priced              priceCampaign output
 * @param {Array}  [args.pastUsed]          research.sections.account.past.used
 * @param {number} [args.dailyBudgetCents]
 * @param {number} [args.durationDays]
 * @param {number} [args.ownerGoalCents]    the owner's own goal, set only when they explicitly asked
 * @returns {Object|null} null when nothing priced a result
 */
export function computePlanGoal({ objective, priced, pastUsed = null, dailyBudgetCents = null, durationDays = null, ownerGoalCents = null }) {
  const expected = pos(priced?.projected?.cents);
  if (!expected) return null;
  const range = priced.projected.benchmark_range || priced.projected.range || null;
  const proven = bestProvenCost(pastUsed, objective);
  const benchLow = pos(range?.low);

  let goal = expected;
  let basis = EXPECTED_BASIS[priced.projected.source] || "category_estimate";
  if (proven && proven < goal) { goal = proven; basis = "past_campaigns"; }
  else if (benchLow && benchLow < goal) { goal = benchLow; basis = "category_estimate"; }

  const revenue = pos(priced.revenue_per_order_cents);
  const breakEvenSale = pos(priced.break_even_per_sale_cents);
  const sales = objective === "SALES";
  // The profit line: a sale's margin, or on leads what the owner's close rate makes a lead worth.
  const profitLine = sales ? breakEvenSale : pos(priced.break_even_per_result_cents);
  let realistic = null;
  if (profitLine && goal > profitLine) {
    realistic = { cost_per_result_cents: goal, basis, why: goalWhy({ basis, proven, range }) };
    goal = profitLine;
    basis = "break_even";
  }
  // The owner's word replaces the goal outright, even an unprofitable one: it is their call.
  if (pos(ownerGoalCents)) { goal = pos(ownerGoalCents); basis = "owner_stated"; realistic = null; }

  const results = (cost) => projectResultsAtGoal({ dailyBudgetCents, durationDays, goalCostCents: cost, resultsPer: resultsPerCost(objective) }).over_window;
  return {
    objective,
    expected: {
      cost_per_result_cents: expected,
      roas: sales ? ratio(revenue, expected) : null,
      results_over_window: results(expected),
      basis: EXPECTED_BASIS[priced.projected.source] || "category_estimate",
      range: range?.low > 0 && range?.high > 0 ? { low: pos(range.low), high: pos(range.high) } : null,
    },
    goal: {
      cost_per_result_cents: goal,
      roas: sales ? ratio(revenue, goal) : null,
      results_over_window: results(goal),
      basis,
      why: goalWhy({ basis, proven, range }),
      // Present only when break-even is below what the market has shown: the market's good end.
      realistic: realistic && { ...realistic, roas: sales ? ratio(revenue, realistic.cost_per_result_cents) : null, results_over_window: results(realistic.cost_per_result_cents) },
    },
    side_check: sideCheck({ sales, priced, revenue, breakEvenSale }),
  };
}

/** One plain line on where the goal came from, with the figure it rests on. */
function goalWhy({ basis, proven, range }) {
  const d = (c) => `$${(c / 100).toFixed(2)}`;
  if (basis === "past_campaigns" && proven) return `The best past campaign like this one paid ${d(proven)} per result.`;
  if (basis === "category_estimate" && range?.low > 0 && range?.high > 0) return `The good end of the category range, ${d(range.low)} to ${d(range.high)}.`;
  if (basis === "break_even") return "Break-even: the most a result can cost and still make money.";
  if (basis === "owner_stated") return "The goal the owner set.";
  return "The expected cost, with no range or past campaign to aim below yet.";
}

/** What a result is worth, only when the owner gave what prices it. Never graded against. */
function sideCheck({ sales, priced, revenue, breakEvenSale }) {
  if (sales) return breakEvenSale ? { break_even_per_result_cents: breakEvenSale, break_even_roas: ratio(revenue, breakEvenSale) } : null;
  const perResult = pos(priced.break_even_per_result_cents);
  return perResult ? { break_even_per_result_cents: perResult, value_source: priced.value_per_result_source || null } : null;
}
