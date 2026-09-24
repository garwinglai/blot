/**
 * What this campaign is aiming for, shaped by its objective — the one section an owner
 * reads before deciding whether to fund it.
 *
 * ⚠️ THE QUESTION IS NOT THE SAME FOR EVERY OBJECTIVE, so neither is this. A sales or
 * leads campaign buys something with a value, so the honest goal is PROFIT: what a result
 * is worth, what we plan to pay, and what is left. Traffic, awareness and engagement buy
 * no sale at all, so profit is unanswerable and claiming otherwise would be the worst kind
 * of confident wrong. Their goal is VOLUME: what a result costs and how many the budget
 * buys. `kind` says which question this plan can answer.
 *
 * ⚠️ ONE EXPECTED-RESULTS NUMBER, FROM THE COMMITMENT. The panel used to headline
 * `plan_level.sales_low`–`sales_high` ("9 to 24 leads") while the commitment right beside
 * it said 15 and the plan's own `duration_why` said "around 15" — two layers each picking
 * their own number for one question, on one page. The commitment is the bar the analyzer
 * later grades against, so it wins here; the projected range stays as a spread ON that
 * number, never as a rival headline. See project_campaign_loop_gaps_2026_09.
 *
 * ⚠️ THE MONEY FLOW IS DERIVED FROM TWO NUMBERS THE PLAN ALREADY AGREED ON, never
 * re-multiplied from price and margin. `break_even_per_result_cents` IS what the business
 * keeps per result, so gross = results x break-even, and profit = gross - spend. Because
 * both come off the commitment, the flow can never disagree with the verdict: it shows a
 * loss exactly when the goal is above break-even, by construction rather than by luck.
 *
 * Pure. Null goal or budget returns nulls rather than zeros — "not computable" and "none"
 * are different answers, and a zero here reads as a real forecast of nothing.
 */

import { normalizeToBlotObjective, isUpperFunnelObjective } from "@/lib/ads/business/objectiveMapping";
import { readCommitment } from "@/lib/ads/plan/planCommitment";
import { projectResultsAtGoal } from "@/lib/ads/business/projectResultsAtGoal";
import { readResultNoun } from "@/lib/ads/plan/readCampaignStrategy";

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const positive = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };
const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** What one result is called on an upper-funnel plan, where there is no sale to name. */
const UPPER_NOUN = {
  TRAFFIC: { one: "visit", many: "visits" },
  AWARENESS: { one: "person reached", many: "people reached" },
  ENGAGEMENT: { one: "interaction", many: "interactions" },
};

/**
 * ⚠️ A PLURAL HAS TO BE THE PLURAL OF ITS OWN SINGULAR. `lead` mapped to "signups" here, which
 * never showed while a surface used one form at a time and read as an error the moment one
 * sentence used both: "about $94.12 a lead, that is roughly 15 signups." If "signup" is the
 * word we want for leads campaigns, the SINGULAR has to move too, in `readResultNoun`, so every
 * surface changes together.
 */
const PLURAL = { sale: "sales", lead: "leads", install: "installs" };

/**
 * A basis an owner can weigh. `category_estimate` is the common one and the reason the
 * whole section carries a caveat: it is what results cost OTHER businesses in this
 * category, and saying so is the difference between a forecast and a promise.
 */
const BASIS_PLAIN = {
  category_estimate: "published industry benchmarks for this category, not your account",
  account_delivery: "what results have actually cost on your ad account",
  account_history: "what this product's past campaigns actually cost",
  owner_stated: "the number you gave us",
};

export function readPlanGoal(planData) {
  if (!planData) return null;
  const objective = normalizeToBlotObjective(
    text(planData.objective) || text(planData.campaigns?.[0]?.objective),
  );
  const dailyCents = positive(planData.daily_budget_cents) ?? positive(planData.budget_cents);
  const days = positive(planData.schedule?.duration_days);
  const po = planData.hypothesis?.projected_outcomes || {};
  const spendCents = positive(po.plan_level?.total_spend_cents)
    ?? (dailyCents && days ? dailyCents * days : null);

  const range = po.projected_cpa_range_cents || {};
  const costRange = {
    lowCents: positive(range.low),
    midCents: positive(range.mid),
    highCents: positive(range.high),
  };

  const c = readCommitment(planData);
  const basis = text(c?.goal_cost_basis);
  const common = {
    objective,
    spendCents,
    durationDays: days,
    costRange,
    basis,
    basisPlain: basis ? BASIS_PLAIN[basis] || null : null,
    goalCostWhy: text(c?.goal_cost_why),
  };

  if (isUpperFunnelObjective(objective)) return upperFunnelGoal({ ...common, planData });
  return profitGoal({ ...common, planData, commitment: c });
}

/**
 * Traffic, awareness and engagement. ⚠️ NO PROFIT ROW, AND IT SAYS SO. The volume band
 * comes from the cost range rather than a goal, because these plans rarely carry one —
 * and a range an owner can act on beats a point estimate nobody set.
 */
function upperFunnelGoal({ objective, spendCents, costRange, ...rest }) {
  const noun = UPPER_NOUN[objective] || { one: "result", many: "results" };
  const countAt = (cents) => (spendCents && cents ? Math.floor(spendCents / cents) : null);
  return {
    ...rest,
    objective,
    kind: "volume",
    resultNoun: noun.one,
    resultNounPlural: noun.many,
    spendCents,
    costRange,
    // Cheapest cost buys the MOST, so the bands invert. Ordered as the owner reads them:
    // the pessimistic case first, because that is the one that decides whether to fund it.
    volume: {
      fewest: countAt(costRange.highCents),
      middle: countAt(costRange.midCents),
      most: countAt(costRange.lowCents),
    },
    // The honest limit of an upper-funnel plan, carried as a fact rather than left for a
    // surface to remember to say.
    profitIsUnanswerable: true,
  };
}

/** Sales and leads: what a result is worth, what we plan to pay, and what is left. */
function profitGoal({ objective, spendCents, costRange, planData, commitment, ...rest }) {
  const ue = planData.hypothesis?.expected_unit_economics || {};
  const perSale = planData.hypothesis?.projected_outcomes?.per_sale || {};
  const goalCostCents = positive(commitment?.goal_cost_per_result_cents)
    ?? positive(costRange.midCents);
  const breakEvenCents = positive(commitment?.break_even_per_result_cents)
    ?? positive(ue.break_even_per_result_cents);
  const noun = readResultNoun(planData);

  /**
   * ⚠️ DERIVED FROM THE SPEND AND THE GOAL ON SCREEN, not read off the commitment, even
   * though the commitment stores it. On both live plans the two agree exactly (114 =
   * floor($4,200 / $36.76), 15 = floor($1,500 / $94.12)) because the stored figure WAS
   * this division when the promise was made. They stop agreeing the moment the budget
   * moves: the goal is deliberately immutable while volumes re-derive (repriceCommitment),
   * so a stored count against a live budget would draw a profit that does not follow from
   * the goal printed beside it. A test caught exactly that. The stored figure is the
   * promise at launch and belongs to the analyzer's before-and-after, not to this panel.
   */
  const expectedResults = positive(projectResultsAtGoal({
    dailyBudgetCents: planData.daily_budget_cents ?? planData.budget_cents ?? null,
    durationDays: planData.schedule?.duration_days ?? null,
    goalCostCents: goalCostCents,
  }).over_window) ?? positive(commitment?.expected_results_over_window);
  const valuePerResultCents = positive(perSale.value_per_result_cents);

  const revenueCents = expectedResults && valuePerResultCents
    ? expectedResults * valuePerResultCents : null;
  const keptCents = expectedResults && breakEvenCents ? expectedResults * breakEvenCents : null;
  const netCents = keptCents != null && spendCents != null ? keptCents - spendCents : null;

  return {
    ...rest,
    objective,
    kind: "profit",
    resultNoun: noun,
    resultNounPlural: PLURAL[noun] || `${noun}s`,
    spendCents,
    costRange,
    goalCostCents,
    breakEvenCents,
    valuePerResultCents,
    expectedResults,
    // How far the plan is from paying for itself, as the multiple an owner can sanity-check.
    overBreakEvenMultiple: goalCostCents && breakEvenCents
      ? Math.round((goalCostCents / breakEvenCents) * 100) / 100 : null,
    /**
     * Money back per $1 spent, at the cost we are aiming for. The same ratio Meta reports as
     * ROAS, so a surface can put the plan's target in the same column as the published band
     * instead of printing "higher" next to it.
     *
     * ⚠️ REVENUE PER RESULT, NOT MARGIN. It is what the owner will see in Ads Manager, which
     * is the only number the benchmark band is comparable to. Whether that revenue clears
     * cost is `net` and `perResultNetCents`, above.
     */
    targetRoas: goalCostCents && valuePerResultCents
      ? Math.round((valuePerResultCents / goalCostCents) * 100) / 100 : null,
    perResultNetCents: goalCostCents && breakEvenCents ? breakEvenCents - goalCostCents : null,
    flow: buildFlow({ spendCents, expectedResults, revenueCents, keptCents, netCents, noun }),
    net: netCents == null ? null : { cents: netCents, profitable: netCents > 0 },
    // What is missing is a finding, not a blank. An unpriced campaign has not failed a
    // test, it has not taken one — see resultValueLevers for the same rule.
    missing: [
      ...(breakEvenCents ? [] : ["what_a_result_is_worth"]),
      ...(goalCostCents ? [] : ["goal_cost"]),
    ],
  };
}

/**
 * The bars, widest first so each row is read against the largest number on the page.
 * `share` is that row against the widest, which is what a bar chart means; a row with no
 * value is dropped rather than drawn at zero.
 */
function buildFlow({ spendCents, expectedResults, revenueCents, keptCents, netCents, noun }) {
  const rows = [
    { key: "spend", label: "You spend on ads", valueCents: spendCents, tone: "neutral" },
    { key: "results", label: "That buys", count: expectedResults, noun, tone: "muted" },
    { key: "revenue", label: "Worth", valueCents: revenueCents, tone: "accent" },
    { key: "kept", label: "Left after your costs", valueCents: keptCents, tone: "soft" },
  ].filter((r) => r.valueCents != null || r.count != null);
  if (netCents != null) {
    rows.push({
      key: "net",
      label: netCents > 0 ? "Your profit, after ads" : "You lose",
      valueCents: Math.abs(netCents),
      negative: netCents <= 0,
      tone: netCents > 0 ? "good" : "bad",
    });
  }
  const widest = Math.max(...rows.map((r) => r.valueCents || 0), 1);
  return rows.map((r) => ({ ...r, share: r.valueCents ? r.valueCents / widest : null }));
}
