/**
 * Where the gap between what a result costs and what it was supposed to cost actually comes from.
 *
 * ⚠️ THIS EXISTS BECAUSE BLOT ARGUES THE MULTIPLICATION IN PROSE AND GETS IT WRONG ABOUT HALF THE
 * TIME. Cost per link click is `CPM ÷ 1000 ÷ CTR`, and nothing on the fact sheet does that sum, so
 * the read reasons about it verbally. Measured across every analysis ever written (2026-09-21):
 *
 *   read 1  "CPM is running high at €19.39 … but the click rate more than compensates"
 *           → €0.61 a click against a €1.08 benchmark. RIGHT.
 *   read 7  "high at $157 … but that's expected for a narrow audience, and it's not what's
 *           breaking this" → $5.49 a click against $2.21. WRONG, and it sent the owner off to
 *           rebuild a landing page that was never the problem.
 *   read 2  "Delivery metrics are solid … a 1.28% link click rate that sits right in range"
 *           → $1.83 a click against $0.85, on the highest-spend campaign in the account.
 *           NEVER ATTEMPTED.
 *
 * Three reads, three outcomes, and no way for the owner to tell which one they got. One row of
 * arithmetic answers all three.
 *
 * ## Why counterfactuals and not a share of the gap
 *
 * The identity is multiplicative — `cost_per_result = (CPM/1000) / (CTR × after_click_rate)` — so
 * apportioning a gap across its terms is order-dependent, and the dollar figures from a log-space
 * apportionment do not sum back to the gap without a fudge. A per-term COUNTERFACTUAL needs no
 * apportionment and is exact: hold everything else where it actually is, move one term to plan,
 * recompute. "If it cost what we planned to be seen, a lead would be $12 instead of $94" is both
 * arithmetically true and the sentence an owner can act on.
 *
 * ## Why only CPM and click rate are compared to the plan
 *
 * ⚠️ THE PLAN'S BAND DENOMINATORS ARE DOCUMENTED ONLY IN THEIR CITED SOURCE PROSE, NOT IN THE
 * SCHEMA. `expected_bands` carries `metric: "purchase", display_name: "Purchase rate"` and nothing
 * that says purchases per WHAT — while `objectiveProfiles` defines the campaign's own purchase rate
 * as purchases per CHECKOUT. Benchmark publishers almost always mean per session or per click. So
 * mapping those two to each other would compare a rate to a different rate and produce a confident
 * wrong attribution, which is worse than no attribution at all.
 *
 * CPM has no denominator to get wrong, and click-through rate means clicks per impression
 * everywhere. Those two are compared. Everything below the click is handled as a RESIDUAL —
 * `if_both_at_plan_cents` puts CPM and CTR on plan and asks whether the cost is then acceptable.
 * If it still is not, the leak is below the click, and that inference needs no band at all.
 *
 * Pure. Attached onto `facts` by analyzeCampaign (gatherFacts stays synchronous and plan-free).
 */

import { MIN_IMPRESSIONS, MIN_CLICKS, MIN_CONVERSIONS_FOR_ECON } from "./gatherFacts";

/** A band's low/mid/high, in the unit the band declares. */
function band(bands, metric) {
  const b = (Array.isArray(bands) ? bands : []).find((x) => x?.metric === metric);
  if (!b) return null;
  // ⚠️ THE VALUES ARRIVE AS STRINGS, AND cpm IS IN DOLLARS WHILE click IS A PERCENT. Verified on
  // live plan 2e25b242: `{low: "12", high: "28"}` for cpm and `{low: "0.8", high: "2"}` for click.
  // A missing Number() here silently string-concatenates in the arithmetic below.
  const low = Number(b.low);
  const high = Number(b.high);
  if (!(low > 0 && high > 0)) return null;
  const mid = Number(b.mid) > 0 ? Number(b.mid) : (low + high) / 2;
  return { low, mid, high };
}

/**
 * The analyzer's own sourced ranges, in the units `band()` returns (cpm in DOLLARS, ctr in
 * percent) so the arithmetic below is unit-blind to where a band came from.
 *
 * ⚠️ `benchmarks.metrics` KEEPS CPM IN CENTS while `expected_bands` keeps it in dollars. Mixing the
 * two without this conversion silently prices a click a hundredfold wrong.
 */
function industryBands(facts) {
  const metrics = facts?.benchmarks?.metrics || [];
  const pick = (key) => {
    const m = metrics.find((x) => x?.key === key);
    return m && Number(m.low) > 0 && Number(m.high) > 0 ? { low: Number(m.low), high: Number(m.high) } : null;
  };
  const cpmCents = pick("cpm");
  const ctr = pick("ctr");
  const withMid = (b) => (b ? { ...b, mid: (b.low + b.high) / 2 } : null);
  return {
    cpm: cpmCents ? withMid({ low: cpmCents.low / 100, high: cpmCents.high / 100 }) : null,
    ctr: withMid(ctr),
  };
}

const position = (value, b) => (value == null || !b ? null : value < b.low ? "below" : value > b.high ? "above" : "in_range");
const cents = (n) => (Number.isFinite(n) ? Math.round(n) : null);
const round2 = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : null);

/**
 * @param {Object} facts - gatherFacts output
 * @param {Object|null} plan - buildPlanSummary output (for the goal) — bands come from planData
 * @param {Array|null} expectedBands - plan_data.hypothesis.expected_bands
 * @returns {Object|null} null when there is nothing to compare against
 */
export function buildFunnelVsPlan(facts, plan, expectedBands) {
  let cpmBand = band(expectedBands, "cpm");
  let ctrBand = band(expectedBands, "click");
  let basis = cpmBand || ctrBand ? "plan_expected_bands" : null;
  /**
   * ⚠️ AN IMPORTED CAMPAIGN HAS NO PLAN AND THEREFORE NO BANDS — AND THAT IS MOST OF THE BOOK.
   * Two of the three campaigns ever analysed were imported, so gating this whole block on a
   * Blot-built plan would switch off the one finding it exists for on exactly the campaigns a new
   * owner brings with them. The analyzer already resolves a sourced industry CPM/CTR range for
   * every campaign (`facts.benchmarks`), so fall back to it and SAY SO — `basis` is what lets the
   * read weigh a cited category estimate differently from this plan's own committed bands.
   */
  if (!cpmBand && !ctrBand) {
    const fromIndustry = industryBands(facts);
    cpmBand = fromIndustry.cpm;
    ctrBand = fromIndustry.ctr;
    if (cpmBand || ctrBand) basis = "industry_estimate";
  }
  const goalCents = plan?.commitment?.goal_cost_per_result_cents ?? null;
  // Nothing planned to compare against, and no goal either → this block would say nothing.
  if (!cpmBand && !ctrBand && !goalCents) return null;

  const spend = facts?.economics?.spend_cents ?? null;
  const impressions = facts?.campaign?.impressions ?? 0;
  const results = facts?.economics?.results ?? 0;
  // ⚠️ LINK clicks, from the funnel's own Clicks stage — `campaign.clicks` counts reactions,
  // comments and profile taps, none of which ever open the page, so pricing a click with it
  // understates what traffic costs on exactly the campaigns that got engagement.
  const clickStage = (facts?.funnel?.stages || []).find((s) => s.key === "clicks");
  const linkClicks = clickStage?.count ?? null;

  const cpmActual = facts?.snapshots?.window?.cpm_cents
    ?? (impressions > 0 && spend != null ? cents((spend / impressions) * 1000) : null);
  const ctrActual = impressions > 0 && linkClicks != null ? round2((linkClicks / impressions) * 100) : null;

  // ── What traffic costs, readable with ZERO results ──────────────────────────
  // This is the half that was fumbled in three of the reads above, and it needs only impressions
  // and clicks — so it lands on the eight-in-nine campaigns that never reached enough results to
  // price one at all.
  const enoughDelivery = impressions >= MIN_IMPRESSIONS && (linkClicks || 0) >= MIN_CLICKS;
  const actualPerClick = enoughDelivery && linkClicks > 0 && spend != null ? cents(spend / linkClicks) : null;
  const plannedPerClick = cpmBand && ctrBand ? cents((cpmBand.mid * 100) / 1000 / (ctrBand.mid / 100)) : null;

  const perClick = {
    readable: !!actualPerClick,
    ...(actualPerClick ? {} : {
      not_readable_reason: impressions < MIN_IMPRESSIONS
        ? `only ${impressions} impressions (need ${MIN_IMPRESSIONS}+)`
        : `only ${linkClicks || 0} link clicks (need ${MIN_CLICKS}+)`,
    }),
    actual_cents: actualPerClick,
    planned_cents: plannedPerClick,
    ratio: actualPerClick && plannedPerClick ? round2(actualPerClick / plannedPerClick) : null,
    cpm: cpmActual == null ? null : {
      actual_cents: cpmActual,
      planned_low_cents: cpmBand ? cents(cpmBand.low * 100) : null,
      planned_high_cents: cpmBand ? cents(cpmBand.high * 100) : null,
      position: cpmBand ? position(cpmActual / 100, cpmBand) : null,
    },
    click_rate: ctrActual == null ? null : {
      actual_pct: ctrActual,
      planned_low_pct: ctrBand?.low ?? null,
      planned_high_pct: ctrBand?.high ?? null,
      position: position(ctrActual, ctrBand),
    },
  };

  // ── What a result costs against the goal, and which term owns the gap ───────
  const actualPerResult = facts?.economics?.cpa_cents ?? null;
  // Each counterfactual moves ONE term to its planned midpoint and leaves the rest where they are.
  // Exact arithmetic on the identity, so these need no apportionment and cannot double-count.
  const scaleCpm = cpmBand && cpmActual > 0 ? (cpmBand.mid * 100) / cpmActual : null;
  const scaleCtr = ctrBand && ctrActual > 0 ? ctrActual / ctrBand.mid : null;
  const ifCpm = actualPerResult != null && scaleCpm ? cents(actualPerResult * scaleCpm) : null;
  const ifCtr = actualPerResult != null && scaleCtr ? cents(actualPerResult * scaleCtr) : null;
  const ifBoth = actualPerResult != null && scaleCpm && scaleCtr ? cents(actualPerResult * scaleCpm * scaleCtr) : null;

  const perResult = {
    readable: results >= MIN_CONVERSIONS_FOR_ECON && actualPerResult != null,
    ...(results >= MIN_CONVERSIONS_FOR_ECON ? {} : {
      not_readable_reason: `only ${results} result${results === 1 ? "" : "s"} (need ${MIN_CONVERSIONS_FOR_ECON}+ to price one)`,
    }),
    actual_cents: actualPerResult,
    goal_cents: goalCents,
    ratio_to_goal: actualPerResult != null && goalCents ? round2(actualPerResult / goalCents) : null,
    if_cpm_at_plan_cents: ifCpm,
    if_click_rate_at_plan_cents: ifCtr,
    if_both_at_plan_cents: ifBoth,
    /**
     * ⚠️ THE ONE INFERENCE THAT NEEDS NO BAND. With CPM and click rate both moved to plan, anything
     * still above the goal has to come from below the click — the page, the offer, the audience's
     * intent. True or false, it is exact, and it is the answer that would have stopped read 7
     * blaming a landing page on a campaign whose whole problem was a $157 CPM.
     */
    after_click_is_the_gap: ifBoth != null && goalCents ? ifBoth > goalCents : null,
  };

  return {
    // Where the compared-against numbers came from, so the read can weigh them like any other
    // estimate: this plan's own committed bands, or a category estimate standing in for them.
    basis: basis || "goal_only",
    cost_per_click: perClick,
    cost_per_result: perResult,
  };
}
