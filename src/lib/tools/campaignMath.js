/**
 * The arithmetic a campaign read stands on. Pure, no I/O, no model.
 *
 * ⚠️ THIS LAYER OWNS THE MATH AND THE MODEL NEVER REDOES IT. Same division of
 * labor as gatherFacts (see project_layered_llm_architecture): the LLM never
 * computes a rate, never divides a budget by a CPA, and never invents a
 * threshold. It reads these numbers and says what they mean. A model asked to do
 * both will get the arithmetic subtly wrong in a way that reads perfectly fluent.
 *
 * ⚠️ gatherFacts ALREADY DOES THE FUNNEL, THE LEAK AND THE ECONOMICS. This file
 * is only the things it cannot do from a Meta export, which are the things that
 * need the campaign's SHAPE — how many ad sets, at what budget, for how long. On
 * a real account those come from the Meta API; here the owner types them, so they
 * arrive by a different road and get computed here.
 *
 * ⚠️ NO SCORES. Nothing here multiplies normalized factors by weights we invented
 * (feedback_no_invented_scores). Every number below is either a plain division or
 * a documented platform constant.
 */

/**
 * Meta's documented learning-phase exit bar: about 50 optimization events per ad
 * set per rolling 7 days.
 *
 * ⚠️ A FACT ABOUT THE PLATFORM, NOT A BLOT OPINION. It is the denominator that
 * turns a daily budget from a number into a constraint, which is why it can be
 * stated flatly. Source: Meta Business Help Center, "About the learning phase".
 * Mirrored from gatherFacts so both layers speak one language about it.
 */
import { META_LEARNING_EVENTS_PER_WEEK as LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/resultFloors";
export { LEARNING_EVENTS_PER_WEEK };

/** 50 events a week is 7.14 a day, so the daily budget has to clear 7.14 x CPA. */
export const LEARNING_BUDGET_MULTIPLE = LEARNING_EVENTS_PER_WEEK / 7;

const round = (n, dp = 2) => (Number.isFinite(n) ? Math.round(n * 10 ** dp) / 10 ** dp : null);
const divide = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b > 0 ? a / b : null);

/**
 * What one result has to cost to break even.
 *
 * ⚠️ NOTHING FEEDS THIS RIGHT NOW, AND THAT IS DELIBERATE RATHER THAN BROKEN. The
 * free-tool form stopped asking for unit price, margin and close rate to keep
 * itself short, so `economics` arrives empty and every call returns null — which
 * is exactly what the guards below were written for, and what makes
 * `campaignShapeFacts` report `profitable: null` instead of guessing. The logic
 * is kept because it is correct and tested, and because restoring the fields in
 * campaignFields is the only change needed to switch the profit read back on.
 *
 * ⚠️ MARGIN, NOT REVENUE. A $60 product at 55% margin breaks even at $33 a sale,
 * not $60 — and an owner comparing a $45 CPA against their price concludes they
 * are winning when they are losing $12 a sale. This is the single most common
 * mistake in the whole category and the reason the form insists on a margin.
 *
 * ⚠️ FOR LEADS IT RUNS THROUGH THE CLOSE RATE. A lead is not a sale. At a 20%
 * close on a $2,000 deal at 60% margin, a lead is worth $240 and a $180 cost per
 * lead is fine; at a 4% close the same lead is worth $48 and that campaign is a
 * disaster. Cost per lead alone cannot tell those two apart, which is why this
 * tool refuses to talk about one without the other.
 */
export function breakEvenPerResult(objective, economics = {}) {
  if (objective === "sales") {
    const price = economics.unit_price;
    const margin = economics.margin_pct;
    if (!Number.isFinite(price) || !Number.isFinite(margin)) return null;
    return round(price * (margin / 100));
  }

  if (objective === "leads") {
    const deal = economics.deal_value;
    const close = economics.close_rate_pct;
    const margin = economics.margin_pct_leads;
    if (!Number.isFinite(deal) || !Number.isFinite(close) || !Number.isFinite(margin)) return null;
    return round(deal * (margin / 100) * (close / 100));
  }

  // Traffic, engagement, awareness and installs have no revenue attached at this
  // layer, and inventing a value for a click would be fiction dressed as a number.
  return null;
}

/** Which submitted field is "a result" for this objective. */
export const RESULT_FIELD = {
  sales: "purchases",
  leads: "leads",
  traffic: "landing_page_views",
  engagement: "engagements",
  awareness: "reach",
  app: "installs",
};

/**
 * Everything the shape of the campaign implies.
 *
 * @param {string} objective
 * @param {object} metrics    validated delivery + result numbers, in dollars
 * @param {object} economics  validated economics, in dollars and percents
 */
export function campaignShapeFacts(objective, metrics = {}, economics = {}) {
  const results = metrics[RESULT_FIELD[objective]] ?? null;
  const spend = metrics.spend ?? null;
  const dailyBudget = metrics.daily_budget ?? null;
  const adSets = metrics.ad_sets ?? null;
  const ads = metrics.ads ?? null;
  const days = metrics.days_running ?? null;
  const isCbo = metrics.budget_level === "cbo";

  const costPerResult = round(divide(spend, results));
  const breakEven = breakEvenPerResult(objective, economics);

  // ── Learning phase ──
  //
  // What the budget can actually buy in a week at the cost results are landing
  // at. Below 50 the ad set never stabilizes, every reading runs 20-50% high, and
  // judging the campaign at all is premature — which changes the advice from
  // "kill this" to "it has not been given a chance yet".
  const eventsPerWeek = costPerResult ? round(divide(dailyBudget * 7, costPerResult), 1) : null;
  const budgetForLearning = costPerResult ? round(costPerResult * LEARNING_BUDGET_MULTIPLE) : null;

  // ⚠️ ON A CBO CAMPAIGN THE BAR IS THE CAMPAIGN, ON ABO IT IS EACH AD SET, and
  // getting this backwards inverts the advice. Five ad sets at $20 under one $100
  // CBO is one healthy learning cycle; the same five with their own $20 budgets
  // are five starved ones. Same money, opposite diagnosis.
  const perAdSetBudget = !isCbo && adSets ? round(divide(dailyBudget, adSets)) : null;
  const perAdSetEventsPerWeek =
    !isCbo && perAdSetBudget && costPerResult ? round(divide(perAdSetBudget * 7, costPerResult), 1) : null;

  const learningUnit = isCbo ? "campaign" : "ad set";
  const learningEvents = isCbo ? eventsPerWeek : perAdSetEventsPerWeek;

  return {
    days_running: days,
    daily_budget: dailyBudget,
    budget_level: isCbo ? "campaign (Advantage+ campaign budget)" : "each ad set",
    ad_sets: adSets,
    ads: ads,
    ads_per_ad_set: adSets ? round(divide(ads, adSets), 1) : null,

    spend_total: spend,
    results_total: results,
    cost_per_result: costPerResult,

    break_even_cost_per_result: breakEven,
    // ⚠️ THE VERDICT ON MONEY IS A COMPARISON, NOT A SCORE. Either it costs less
    // than it is worth or it does not. Null when we were not given enough to say,
    // and null must stay null rather than becoming "unknown but probably fine".
    profitable: breakEven != null && costPerResult != null ? costPerResult < breakEven : null,
    margin_per_result:
      breakEven != null && costPerResult != null ? round(breakEven - costPerResult) : null,

    learning_unit: learningUnit,
    learning_events_per_week: learningEvents,
    learning_bar: LEARNING_EVENTS_PER_WEEK,
    exits_learning: learningEvents != null ? learningEvents >= LEARNING_EVENTS_PER_WEEK : null,
    daily_budget_needed_to_exit_learning: budgetForLearning,
    per_ad_set_daily_budget: perAdSetBudget,

    // Plain ratios, computed here so nothing downstream has to divide.
    ctr_pct: round(divide(metrics.link_clicks * 100, metrics.impressions), 2),
    cpm: round(divide(metrics.spend * 1000, metrics.impressions)),
    cost_per_click: round(divide(spend, metrics.link_clicks)),
    frequency: metrics.frequency ?? null,
  };
}

/**
 * Is there enough here to say anything at all.
 *
 * ⚠️ SAYING "NOT YET" IS A REAL ANSWER AND OFTEN THE RIGHT ONE. Below these
 * floors a cost per result is noise, and a confident verdict on noise is exactly
 * the failure that makes free tools worthless. The floors match the ones the
 * analyzer uses on live campaigns, so the product speaks one language about what
 * counts as enough data.
 */
export const MIN_IMPRESSIONS = 500;
export const MIN_CLICKS = 20;
export const MIN_RESULTS_FOR_ECONOMICS = 10;

export function readiness(objective, metrics = {}) {
  const results = metrics[RESULT_FIELD[objective]] ?? 0;
  const notes = [];

  if ((metrics.impressions || 0) < MIN_IMPRESSIONS) {
    notes.push(`Only ${metrics.impressions || 0} impressions so far, which is below the ${MIN_IMPRESSIONS} it takes before delivery numbers mean anything.`);
  }
  if ((metrics.link_clicks || 0) < MIN_CLICKS) {
    notes.push(`Only ${metrics.link_clicks || 0} link clicks, which is below the ${MIN_CLICKS} it takes to read a click-through rate.`);
  }
  if (results < MIN_RESULTS_FOR_ECONOMICS) {
    notes.push(`Only ${results} results, so the cost per result is directional at best. It takes about ${MIN_RESULTS_FOR_ECONOMICS} before it settles.`);
  }

  return { enough: notes.length === 0, notes };
}
