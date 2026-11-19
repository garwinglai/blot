/**
 * The drop-off table: each step of the funnel, how often it happened, and what normal looks like.
 *
 * ⚠️ THIS EXISTS BECAUSE THE MODEL WAS BEING ASKED TO DRAW IT AND WOULD NOT. The report has had a
 * chart fence and a prompt asking for one for a while; across the last eight real reads it
 * produced ONE chart and almost no tables, while 35 groups of structured facts sat persisted
 * beside every one of them. So the arrangement was wrong rather than the instruction: the house
 * rule is that deterministic systems do arithmetic and layout, and the model reasons. This draws
 * the numbers. The model keeps the judgment.
 *
 * ⚠️ IT INVENTS NOTHING AND COMPUTES ALMOST NOTHING. Every figure here is already on the fact
 * sheet the analysis reasoned from, which is the point: the table and the written read cannot
 * disagree, because they are the same numbers rendered twice.
 *
 * Pure, so the whole table is testable without rendering.
 */

/** A stage's rate is stored as a ratio (0.0284); the table shows a percentage. */
import { readTrust, isDeliveryStage, mayJudge } from "./readTrust";

const asPct = (ratio) => (typeof ratio === "number" && Number.isFinite(ratio) ? ratio * 100 : null);
const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : null);

/**
 * Which published band judges which step.
 *
 * ⚠️ THE LAST STEP IS MEASURED AGAINST CLICKS, NOT AGAINST THE STEP ABOVE IT. `result_rate` in the
 * benchmark block is results per click, while the funnel's own last stage carries results per
 * landing-page view. Pairing them by position would put a band next to a rate it does not
 * describe, which is worse than showing no band at all.
 */
const BAND_FOR_RATE = { ctr: "ctr" };

/**
 * @param {Object} facts - the persisted fact sheet (health.signals.break_even.fact_sheet)
 * @returns {{rows: Array, takeaway: string|null, basisLabel: string|null}|null} null when there is
 *   no funnel worth drawing (an imported campaign with no stages, a run with no impressions)
 */
export function readReportFunnel(facts) {
  const stages = Array.isArray(facts?.funnel?.stages) ? facts.funnel.stages : [];
  if (stages.length < 2) return null;

  const metrics = Array.isArray(facts?.benchmarks?.metrics) ? facts.benchmarks.metrics : [];
  const band = (key) => metrics.find((m) => m?.key === key) || null;
  const arrival = facts?.funnel?.page_arrival || null;

  const trust = readTrust(facts);
  const spendCents = num(facts?.economics?.spend_cents);
  const rows = stages.map((s, i) => {
    const pct = asPct(s?.rate);
    // Over 100% only because Meta credits a step to an earlier click. A percentage there reads as
    // a result, so the step says what happened in words instead.
    const overflow = s?.more_than_inflow === true;
    return {
      key: s?.key || `stage_${i}`,
      label: s?.label || "",
      count: num(s?.count),
      // The first step has no rate: everyone who saw the ad is where the funnel starts.
      ratePct: i === 0 || overflow ? null : pct,
      // What the rate is a share of, named, so "2.84% of impressions" reads without a key.
      of: i === 0 ? null : String(stages[i - 1]?.label || "").toLowerCase() || null,
      overflow,
      normal: normalFor(s, band, arrival),
      // Only stated when a band exists to state it against AND the data can carry a judgment, so
      // a step with no comparison reads as "no view" rather than as "fine".
      standing: overflow || !mayJudge(trust, isDeliveryStage(s?.key)) ? null : standingFor(s, pct, band, arrival),
      cost: costFor(s, i, spendCents, band, trust),
    };
  });

  return {
    rows,
    takeaway: takeawayFor(facts, arrival),
    caution: cautionFor(trust, stages),
    basisLabel: facts?.benchmarks?.basis_label || null,
  };
}

/**
 * What each step cost: the spend over the step's count, per 1,000 for the first step (CPM).
 *
 * ⚠️ EVERY NUMBER THE READ CITES MUST BE ON THE PAGE. Blot's Funnel line judges the price of
 * reaching people, and the block showed no price at all, so the owner was handed "$156" with
 * nothing to find it in (owner, 2026-11-19). Spend over count is the same arithmetic Meta uses.
 * Only a step with a published cost band (cpm, cpc) carries a standing, and only when the data
 * can carry a judgment.
 */
const COST_BAND = { impressions: "cpm", clicks: "cpc" };
const POSITION = { above: "high", below: "low", in_range: "normal", within: "normal" };

function costFor(stage, i, spendCents, band, trust) {
  const count = num(stage?.count);
  if (!spendCents || !count) return null;
  const first = i === 0;
  const cents = first ? (spendCents / count) * 1000 : spendCents / count;
  const b = band(COST_BAND[stage?.key]);
  const judged = b?.unit === "cents" && mayJudge(trust, isDeliveryStage(stage?.key));
  return {
    cents: Math.round(cents),
    per: first ? "per 1,000 views (CPM)" : `per ${String(stage?.label || "result").toLowerCase().replace(/s$/, "")}`,
    standing: judged ? POSITION[b.position] || null : null,
    normal: b?.unit === "cents" ? { low: b.low, high: b.high } : null,
  };
}

/** What normal looks like for this step, as a phrase, or null when nothing describes it. */
function normalFor(stage, band, arrival) {
  if (stage?.key === "landing_page_views") {
    const expectedLoss = num(arrival?.expected_pct);
    return expectedLoss == null ? null : `${Math.round(100 - expectedLoss)}%`; // the card already says "of clicks"
  }
  const b = band(BAND_FOR_RATE[stage?.rateKey]);
  if (!b || b.unit !== "pct") return null;
  return `${b.low}% to ${b.high}%`;
}

/** "above" / "below" / "within", for the pill. Never guessed when there is no band. */
function standingFor(stage, pct, band, arrival) {
  if (stage?.key === "landing_page_views") {
    if (pct == null || num(arrival?.expected_pct) == null) return null;
    return arrival.worse_than_expected ? "below" : "within";
  }
  const b = band(BAND_FOR_RATE[stage?.rateKey]);
  if (!b || pct == null) return null;
  if (pct < b.low) return b.lower_is_better ? "above" : "below";
  if (pct > b.high) return b.lower_is_better ? "below" : "above";
  return "within";
}

/**
 * The one sentence under the table.
 *
 * ⚠️ ONLY WHEN THE LOSS IS WORSE THAN EXPECTED, AND SAID IN PEOPLE AND DOLLARS. Some share of
 * clicks never reaching the page is normal on every campaign, so reporting the raw gap would
 * flag a leak on a healthy funnel. `excess_lost` is the part that is genuinely wrong, and
 * `excess_wasted_cents` is what it cost, which is the half an owner acts on.
 */
function takeawayFor(facts, arrival) {
  if (!arrival?.worse_than_expected) return null;
  const excess = num(arrival.excess_lost);
  const clicks = num(arrival.link_clicks);
  const views = num(arrival.page_views);
  if (!excess || !clicks || views == null) return null;
  const wasted = num(arrival.excess_wasted_cents);
  const money = wasted ? ` That is about $${(wasted / 100).toFixed(2)} of clicks you paid for and lost.` : "";
  return `${clicks} people clicked and ${views} arrived.${money}`;
}

/**
 * The line that stops the owner reading a number the data cannot carry yet. Counts that contradict
 * each other come first: they break the result numbers however long the campaign runs.
 */
function cautionFor(trust, stages) {
  if (trust.countsDisagree) {
    const noun = (stages[stages.length - 1]?.label || "result").toLowerCase();
    return `These counts don't add up: ${trust.countsDisagree}. The ${noun} event is likely firing on the wrong step, so ${noun} can't be trusted yet. Clicks and page views are fine to read.`;
  }
  if (!trust.deliveryReadable) {
    const when = trust.deliveryDays ? ` About ${trust.deliveryDays} more ${trust.deliveryDays === 1 ? "day" : "days"} of delivery.` : "";
    return `Too early to compare with normal.${when}`;
  }
  return null;
}
