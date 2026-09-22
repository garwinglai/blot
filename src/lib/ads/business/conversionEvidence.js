/**
 * What a business's own Meta account says it converts: what the pixel recorded in the
 * last 28 days, and what past campaigns cost per result, grouped by objective. Their own
 * numbers or none, never a category guess. Pure; the caller does the I/O.
 */

import { formatMoney } from "@/lib/utils/money";
import { normalizeToBlotObjective } from "./objectiveMapping";
import { recommendedLearningDailyCents } from "./mathHelpers";

/** What Meta needs each week before an ad set stops guessing. */
import { META_LEARNING_EVENTS_PER_WEEK as LEARNING_EVENTS_PER_WEEK } from "./resultFloors";

/** Meta conversion events that mean money changed hands on the site. */
const PURCHASE_EVENTS = ["PURCHASE"];
/** Events that mean someone handed over contact details. */
const LEAD_EVENTS = ["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"];

const sum = (volumes, keys) => keys.reduce((n, k) => n + (Number(volumes?.[k]) || 0), 0);

/**
 * What the owner's own pixel recorded in the last 28 days, reduced to one question: does
 * money change hands here, or do they collect details?
 *
 * ⚠️ Takes the already-resolved standard-event volumes, never raw event names. An event
 * named "Lead | Try Free" can fire on a button click, so counting names would report
 * clicks as signups.
 *
 * ⚠️ ANY SOURCE, which is why the keys say so. This is the pixel's own /stats edge: every
 * fire from every source, organic and direct alongside ads, and any campaign in any
 * account. It says Meta has a conversion pattern to optimize toward, never what an ad-driven
 * result cost. Live 2026-09-16 an account read 94 leads here and 6 of them came from ads.
 * The cost of the ad-driven ones is observedDelivery's, from spend the account really spent.
 */
export function pixelSignal(volumes) {
  if (!volumes || typeof volumes !== "object") return null;
  const purchases = sum(volumes, PURCHASE_EVENTS);
  const leads = sum(volumes, LEAD_EVENTS);
  if (!purchases && !leads) {
    return { purchases_28d_any_source: 0, leads_28d_any_source: 0, records_nothing: true };
  }
  return { purchases_28d_any_source: purchases, leads_28d_any_source: leads, records_nothing: false };
}

/**
 * Can this budget buy enough of THIS result each week for Meta to learn, at what their
 * own past campaigns paid per result?
 *
 * ⚠️ Their own numbers or none. This divides spend they really spent by results they
 * really got. An objective they have never run reports `null`, never a category guess.
 */
export function reachAtBudget({ costPerResultCents, dailyBudgetCents }) {
  if (!(costPerResultCents > 0) || !(dailyBudgetCents > 0)) return null;
  const weekly = (dailyBudgetCents * 7) / costPerResultCents;
  return {
    weekly_results: Math.round(weekly * 10) / 10,
    clears_learning: weekly >= LEARNING_EVENTS_PER_WEEK,
    daily_to_clear_cents: recommendedLearningDailyCents(costPerResultCents, LEARNING_EVENTS_PER_WEEK),
  };
}

/**
 * What they have actually run, grouped by objective.
 *
 * ⚠️ By the campaign's declared objective, not by what happened to convert. A leads
 * campaign that caught one stray purchase is still a leads campaign.
 */
export function pastObjectives(adSets, currency = "USD", dailyBudgetCents = null) {
  const byObjective = new Map();
  for (const r of adSets || []) {
    const spend = Number(r?.performance?.spend_cents);
    if (!Number.isFinite(spend) || spend <= 0) continue;
    const objective = normalizeToBlotObjective(r?.campaign_objective) || "UNKNOWN";
    const at = byObjective.get(objective) || { objective, ad_sets: 0, spend_cents: 0, results: 0 };
    at.ad_sets += 1;
    at.spend_cents += spend;
    at.results += Number(r?.performance?.conversions) || 0;
    byObjective.set(objective, at);
  }
  return [...byObjective.values()]
    .sort((a, b) => b.spend_cents - a.spend_cents)
    .map((o) => {
      // Their real cost, not a category estimate. Null when nothing converted.
      const cpr = o.results > 0 ? Math.round(o.spend_cents / o.results) : null;
      const reach = reachAtBudget({ costPerResultCents: cpr, dailyBudgetCents });
      return {
        objective: o.objective,
        ad_sets: o.ad_sets,
        results: o.results,
        spend_display: formatMoney(o.spend_cents, currency),
        cost_per_result_cents: cpr,
        cost_per_result_display: cpr ? formatMoney(cpr, currency) : null,
        ...(reach ? {
          weekly_results_at_this_budget: reach.weekly_results,
          clears_learning: reach.clears_learning,
          daily_to_clear_learning_display: reach.daily_to_clear_cents
            ? formatMoney(reach.daily_to_clear_cents, currency) : null,
        } : {}),
      };
    });
}

/**
 * What this account's own auction has actually cost, across every ad set it has run.
 *
 * ⚠️ Measured over impressions, not conversions. Cost per result needs enough
 * conversions to average, which is why thin ad sets are set aside — but CPM and CTR are
 * measured over thousands of impressions, so the same campaigns that can't say what a
 * lead costs can still say what this account pays to be seen and how often people tap.
 * Volumes ride along so the reader can weigh them. Totals, not an average of ratios: a
 * $5 ad set and a $500 one would otherwise count the same. Their own numbers or none.
 *
 * ⚠️ NO COST PER RESULT. NOT EVEN WITH THE COUNT BESIDE IT. This used to divide total
 * spend by total conversions and hand over both, on the reasoning that six results is a
 * different claim than six hundred and the reader can weigh it. Live 2026-09-21, campaign
 * `deb4c21d`, is what that reasoning is worth: one campaign got a single lead for $345.47,
 * another spent $24.71 for five, both were correctly set aside as unreadable, the record
 * priced the plan on the $94.12 category benchmark — and Blot told the owner the goal was
 * "$61.70, what your own recent ads actually paid across 6 results", and that it trusted
 * that over the benchmark. $370.18 / 6.
 *
 * ⚠️ EACH CAMPAIGN IS INDEPENDENT AND AVERAGING THEM IS A LIE (owner call 2026-09-21). The
 * blend describes neither campaign and no campaign anyone could run; it is a $345 lead and
 * a $5 lead in a trench coat. A number that thin cannot be rescued by a caveat next to it,
 * because the number is what gets quoted and the caveat is what gets dropped.
 *
 * So `spend_display` and the per-result cost are gone with it — spend over results is the
 * same division one step apart, and the CPM already says what this account pays to be
 * seen. The result COUNT stays: "your ads produced 6 leads" is a fact, not a rate.
 */
export function observedDelivery(adSets, currency = "USD") {
  const t = { ad_sets: 0, impressions: 0, link_clicks: 0, spend_cents: 0, conversions: 0 };
  for (const r of adSets || []) {
    const p = r?.performance || {};
    const impressions = Number(p.impressions) || 0;
    if (impressions <= 0) continue;
    /**
     * ⚠️ A CAMPAIGN KILLED IN LEARNING PRICES NOTHING. Its CPM is what the auction charged
     * while Meta was still exploring — deliberately unsettled, and the reason the campaign
     * was killed. Live 2026-09-22: two killed ad sets, 2,413 impressions between them, and
     * this reported "$153.41" as what the account pays to be seen, against a category CPM
     * around $27. That is the $61.70 failure in the one metric kept on the argument that
     * pooling impressions is honest — pooling is honest, pooling the LEARNING PHASE is not.
     *
     * Skipped rather than caveated, for the reason the rest of this file now follows: a
     * figure nobody can see is a figure nobody can quote. With nothing left, this returns
     * null and the category benchmark is used, which is the correct answer.
     */
    if (p.killed_in_learning) continue;
    t.ad_sets += 1;
    t.impressions += impressions;
    t.link_clicks += Number(p.link_clicks) || 0;
    t.spend_cents += Number(p.spend_cents) || 0;
    t.conversions += Number(p.conversions) || 0;
  }
  if (!t.impressions || !t.spend_cents) return null;
  const cpmCents = Math.round((t.spend_cents / t.impressions) * 1000);
  return {
    ad_sets: t.ad_sets,
    impressions: t.impressions,
    link_clicks: t.link_clicks,
    // A count, never a rate: what their ads produced, with nothing here to divide it by.
    ad_attributed_results: t.conversions,
    cpm_display: formatMoney(cpmCents, currency),
    cpm_cents: cpmCents,
    ctr_pct: t.link_clicks > 0 ? Math.round((t.link_clicks / t.impressions) * 10000) / 100 : null,
  };
}
