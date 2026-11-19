/**
 * Where the money went and what came back, as bars rather than a paragraph.
 *
 * ⚠️ THE SHAPE FOLLOWS THE OBJECTIVE. A
 * sales campaign can be answered in money at both ends, so it gets the flow: spent, brought
 * back, what is left. A leads campaign has no sale to price, so asking the same question of it
 * produces either a blank row or a guess, and the honest block is spend, count, and cost against
 * the bar the plan committed to. Two shapes because there are genuinely two questions.
 *
 * ⚠️ AN UNKNOWN IS AN EMPTY BAR, NEVER A COMPUTED ONE. Without a margin Blot can say the ads
 * paid for themselves and cannot say the business made money, and those are different claims.
 * The blank bar carries the ask, which is the one moment the owner is looking at the hole it
 * leaves.
 *
 * Pure. Every figure comes off the fact sheet the analysis reasoned from, so the bars and the
 * written read cannot disagree.
 */

import { readTrust } from "./readTrust";

const cents = (n) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null);
const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : null);

/**
 * @param {Object} facts - the persisted fact sheet
 * @returns {Object|null} null when there is no spend to account for
 */
export function readReportMoney(facts) {
  const e = facts?.economics || null;
  const spendCents = cents(e?.spend_cents);
  if (!spendCents) return null;

  const results = num(e.results) ?? 0;
  const noun = resultNoun(facts, results);
  const roas = num(e.roas);

  const common = {
    spendCents,
    // How long the money ran, so "$345 over 7 days" has its days on the page too.
    daysWithSpend: num(facts?.maturity?.days_with_spend),
    results,
    resultNoun: noun,
    costPerResultCents: cents(e.result_cost_cents),
    // ⚠️ A COST PER RESULT ON TOO FEW RESULTS IS NOISE. The analyzer already decided that, so
    // the flag rides along rather than being re-derived at a second threshold.
    lowConfidence: e.low_confidence === true,
    // Counts that contradict each other (more leads than clicks) break the cost per result outright,
    // which is a stronger claim than "too few".
    countsDisagree: readTrust(facts).countsDisagree != null,
  };

  // Nothing here is priced in money on the way out, so the flow would be half empty.
  if (!e.revenue || roas == null) {
    return {
      ...common,
      shape: "count",
      // The plan's two numbers, off the commitment the read graded against.
      goalCostCents: cents(e.goal_cost_per_result_cents),
      expectedCostCents: cents(e.expected_cost_per_result_cents),
      breakEvenCents: cents(e.break_even_result_cost_cents),
    };
  }

  const valueBackCents = Math.round(spendCents * roas);
  const marginKnown = e.margin_known === true;
  return {
    ...common,
    shape: "revenue",
    valueBackCents,
    marginKnown,
    // Only when a margin makes them real. Null is what draws the dashed bar.
    keptCents: null,
    profitCents: null,
    // The ads' own verdict, which is answerable with or without a margin, and is NOT the same
    // claim as "the business made money".
    adsPaidForThemselves: valueBackCents >= spendCents,
    aheadCents: valueBackCents - spendCents,
  };
}

/**
 * What one result is called here, taken from the funnel's own last step so the block and the
 * table beside it use one word. Falls back to the plainest noun rather than inventing one.
 */
function resultNoun(facts, results) {
  const stages = Array.isArray(facts?.funnel?.stages) ? facts.funnel.stages : [];
  const last = stages.length > 1 ? stages[stages.length - 1]?.label : null;
  const word = (last || "results").toLowerCase();
  return results === 1 ? word.replace(/s$/, "") : word;
}
