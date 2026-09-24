/**
 * What the budget is projected to buy, stage by stage down the customer journey.
 *
 * Views → clicks → page arrivals → results. The four numbers an owner actually asks for, each
 * with the rate that produced it and the published band that rate sits in.
 *
 * ⚠️ THE RESULT COUNT IS THE COMMITMENT'S, NOT THE BANDS' PRODUCT, AND THE DIFFERENCE IS REAL.
 * Multiplying the bands' own point estimates through (83,333 views x 1.2% x 70% x 4%) gives 28
 * results on live plan 5e859abc, while the same plan's commitment promises 15 at $94.12 on
 * $1,500. Two estimators, computed at different moments, that were never reconciled. Drawing
 * the bands' answer here would put a funnel ending in 28 directly under a goal section saying
 * 15, on one page, which is the exact failure this codebase keeps writing rules against.
 *
 * So the commitment wins — it is the plan's own promise, it is what `readPlanGoal` states, and
 * it is what the campaign will be judged against. The conversion rate shown on the last row is
 * then DERIVED from it rather than quoted from the band, so the arithmetic on screen closes:
 * 15 of 700 really is 2.1%, and the band beside it says whether 2.1% is normal.
 *
 * Pure.
 */

import { readPlanGoal } from "./readPlanGoal";

const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : null);
const pos = (n) => { const v = num(n); return v != null && v > 0 ? v : null; };

/** The bands this plan carries, by metric. */
function bandsOf(planData) {
  const rows = Array.isArray(planData?.hypothesis?.expected_bands) ? planData.hypothesis.expected_bands : [];
  return new Map(rows.filter((b) => b?.metric).map((b) => [b.metric, b]));
}

const rate = (b) => (b ? pos(b.point) : null);
const bandLabel = (b) => (b && num(b.low) != null && num(b.high) != null ? `${trim(b.low)}% to ${trim(b.high)}%` : null);
const trim = (n) => String(Math.round(n * 10) / 10);

/**
 * @param {Object} planData
 * @returns {{rows: Array, resultNoun: string}|null} null without the views or the results to span
 */
export function readPlanFunnel(planData) {
  const bands = bandsOf(planData);
  const views = pos(bands.get("impression")?.point);
  const goal = readPlanGoal(planData);
  const results = pos(goal?.expectedResults);
  if (!views || !results) return null;

  const clickRate = rate(bands.get("click"));
  const lpvRate = rate(bands.get("lpv"));
  if (!clickRate) return null;

  const clicks = Math.round(views * (clickRate / 100));
  // A plan with no landing-page band skips that rung rather than inventing one: an ad sending
  // people to an instant form has no page to arrive at, and drawing a stage that does not exist
  // is worse than a shorter funnel.
  const arrivals = lpvRate ? Math.round(clicks * (lpvRate / 100)) : null;
  const beforeResult = arrivals ?? clicks;

  const rows = [
    { key: "impression", label: "See your ad", count: views, of: null, band: null },
    {
      key: "click",
      label: "Click it",
      count: clicks,
      of: `${trim(clickRate)}% of views`,
      band: bandLabel(bands.get("click")),
    },
  ];
  if (arrivals != null) {
    rows.push({
      key: "lpv",
      label: "Reach your page",
      count: arrivals,
      of: `${trim(lpvRate)}% of clicks`,
      band: bandLabel(bands.get("lpv")),
    });
  }
  rows.push({
    key: "result",
    label: capitalize(goal.resultNounPlural || "results"),
    count: results,
    // ⚠️ DERIVED FROM THE TWO NUMBERS ABOVE IT, so the column adds up on screen. Quoting the
    // band's own point estimate here would print a rate that does not produce the count beside it.
    of: `${trim((results / beforeResult) * 100)}% of ${arrivals != null ? "visitors" : "clicks"}`,
    band: bandLabel(bands.get(resultMetric(planData))),
    isResult: true,
  });

  return { rows, resultNoun: goal.resultNoun };
}

/** Which band describes the last rung, per objective. */
function resultMetric(planData) {
  const o = String(planData?.objective || planData?.campaigns?.[0]?.objective || "").toUpperCase();
  if (o.includes("LEAD")) return "signup";
  if (o.includes("SALE") || o.includes("CONVERSION")) return "purchase";
  return "signup";
}

const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
