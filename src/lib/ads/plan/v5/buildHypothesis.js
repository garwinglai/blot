/**
 * Build hypothesis for v5 plan_data.
 *
 * hypothesis = target_cpa_band + expected_bands + profitability_verdict +
 * expected_unit_economics + seasonality_note.
 *
 * Path C: bands are resolved at the product level by refreshProductBands and
 * cached on `products.expected_bands`. This function stays SYNC — it accepts
 * the pre-resolved base bands as input, synthesizes the two per-plan metrics
 * (impression count, margin_adjusted_roas), and composes the final hypothesis
 * object.
 *
 * Profitability inputs (cpm/ctr/cvr) are derived from the bands array
 * (cpm.point, click.point, purchase.point) instead of being passed in
 * separately. Single source of truth: the bands array.
 */

import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { computeProfitabilityCheck } from "@/lib/ads/business/profitabilityCheck";
import { addSyntheticPlanLevelBands } from "@/lib/ads/business/resolveExpectedBands";
import { FUNNEL_TAXONOMY_ID, SAAS_FUNNEL_TAXONOMY_ID } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";
import { describeSeasonality } from "@/lib/ads/business/seasonality";
import { valuePerResult, whyValueUnknown } from "@/lib/ads/business/valuePerResult";

// Unmeasured guess — confidence: LOW.
const TARGET_CPA_SPREAD = 0.2;

const VERDICT_STATE = { green: "strong", amber: "tight", red: "weak" };

/**
 * ⚠️ "unknown" and "weak" are different: a missing input must never render as
 * a judgment. A campaign nobody could price reads as "we're missing the number
 * that decides it," not "we ran the numbers and it's bad" — the owner can act
 * on the second and not on the first.
 */
function profitabilityVerdict(p, unknownReason = null) {
  if (!p) {
    return {
      state: "unknown", expected_roas: null, break_even_roas: null, gap_pct: null,
      reasoning: unknownReason || "Not enough inputs to project profitability.",
      alternatives: [],
    };
  }
  return {
    state: VERDICT_STATE[p.verdict] || "tight",
    expected_roas: p.projectedRoas, break_even_roas: p.breakEvenRoas, gap_pct: p.gapPct,
    reasoning: "", alternatives: p.alternatives || [],
  };
}

function pointForMetric(bands, metric) {
  const band = (bands || []).find((b) => b.metric === metric);
  if (!band) return null;
  if (band.point != null) return band.point;
  if (band.low != null && band.high != null) return (band.low + band.high) / 2;
  return null;
}

/**
 * Derive a target_cpa_band entry from the resolved bands' CPA + the
 * computed target_cpa point estimate. Uses the band's source attribution
 * when present so the brief renders provenance correctly.
 */
function buildTargetCpaBand({ targetCpaCents, cpaBand }) {
  const source = cpaBand?.source || {
    tier: "tier3_unavailable",
    tier_label: "Benchmarks unavailable",
    attribution_text: "No cached CPA band for this product",
    evidence_link: null,
  };
  return {
    low_cents: targetCpaCents > 0 ? Math.floor(targetCpaCents * (1 - TARGET_CPA_SPREAD)) : 0,
    high_cents: targetCpaCents > 0 ? Math.ceil(targetCpaCents * (1 + TARGET_CPA_SPREAD)) : 0,
    point_estimate_cents: targetCpaCents,
    source,
    confidence: cpaBand?.confidence || "low",
    data_volume: cpaBand?.data_volume || {},
  };
}

/**
 * @param {Object} args
 * @param {Array} args.expectedBands — base bands array (12-13 entries from product cache OR fresh resolve). Synthetic per-plan metrics will be added by this function.
 * @param {number} args.aovCents
 * @param {number} args.marginPercent
 * @param {number} args.dailyBudgetCents
 * @param {number} args.durationDays
 * @param {"video"|"static_only"|"mixed"} [args.creativeMix="mixed"]
 * @param {string} [args.launchDate]
 * @param {string} [args.funnelTaxonomyId] — ecom_dtc_v1 (default) | saas_signup_v1
 * @param {string} [args.objective] — decides what ONE conversion is worth. Without it a
 *   lead campaign prices every lead as a full sale, which is the bug valuePerResult exists for.
 * @param {number} [args.leadValueCents] — what the owner says a lead is worth
 * @param {number} [args.closeRatePct] — what the owner says converts to paying, 0-100
 * @returns {Object} hypothesis
 */
export function buildHypothesis({
  expectedBands = [],
  aovCents = null, marginPercent = null,
  dailyBudgetCents = null, durationDays = null,
  creativeMix = "mixed",
  launchDate = new Date().toISOString(),
  funnelTaxonomyId = FUNNEL_TAXONOMY_ID,
  objective = "SALES",
  leadValueCents = null,
  closeRatePct = null,
} = {}) {
  const targetCpaCents = computeTargetCpa(aovCents, marginPercent);

  // Derive profitability inputs from the bands array — single source of truth.
  // CPM band is in USD; convert to cents for downstream math.
  const cpmUsd = pointForMetric(expectedBands, "cpm");
  const cpmCents = cpmUsd != null ? Math.round(cpmUsd * 100) : null;
  const ctrPct = pointForMetric(expectedBands, "click");
  // The terminal conversion rate: named `purchase` in the ecom catalog and
  // `signup` in the signup catalog — same position in the funnel math, so read
  // whichever this plan's taxonomy actually carries. Reading `purchase`
  // unconditionally gives every SaaS plan a null CVR, silently collapsing the
  // profitability projection.
  const cvrPct = pointForMetric(
    expectedBands,
    funnelTaxonomyId === SAAS_FUNNEL_TAXONOMY_ID ? "signup" : "purchase",
  );

  // Add per-plan synthetic bands (impression count, margin_adjusted_roas).
  const finalBands = addSyntheticPlanLevelBands(expectedBands, {
    dailyBudgetCents, durationDays, marginPercent, creativeMix, funnelTaxonomyId,
  });
  const tierCounts = finalBands.reduce((acc, b) => {
    const t = b?.source?.tier || "unknown";
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});
  console.info(`[Path C] buildHypothesis bandsIn=${expectedBands.length} bandsOut=${finalBands.length} syntheticsAdded=${finalBands.length - expectedBands.length} tiers=${JSON.stringify(tierCounts)}`);

  const cpaBand = finalBands.find((b) => b.metric === "cpa") || null;
  const target_cpa_band = buildTargetCpaBand({ targetCpaCents, cpaBand });

  // ⚠️ WHAT ONE CONVERSION IS WORTH, decided by what the conversion IS. On SALES
  // this is the unit price and nothing changes. On LEADS it is the price times
  // the rate leads close, and when nobody has said what that rate is, it is
  // null — which stops the projection instead of booking every lead as a sale.
  /**
   * ⚠️ NO BENCHMARK CLOSE RATE. This used to pass the taxonomy's cited signup-to-paid rate as a
   * labelled fallback, on the theory that a labelled guess beats nothing and Blot could still ask.
   * It does not, and the reason is compounding: the cited rate multiplies a ONE-PERIOD gross profit,
   * so on a subscription the result is two borrowed numbers deep. Live plan 2e25b242 came out
   * claiming $11.06 a lead, stamped the campaign `weak`, and built it anyway — while its own band
   * said "No lifetime value set, so this uses one billing period. Real break-even is higher."
   *
   * Owner's rule (2026-09-21): do not guess a close rate or a lifetime value. Leave them empty, make
   * the media plan without them — every media decision is sized from what a result COSTS, not what
   * it is worth — and ask for the real number when there is data to ask against. `resultValueLevers`
   * turns the absence into a question with a number in it instead of a verdict built on borrowed
   * inputs, and `profitability_verdict.state` already carries `unknown` as a real answer.
   */
  const resultValue = valuePerResult({ objective, aovCents, leadValueCents, closeRatePct });

  const profitability = computeProfitabilityCheck({
    valuePerResultCents: resultValue.cents,
    marginPercent, cpmCents, ctrPct, cvrPct,
    dailyBudgetCents, durationDays, launchDate,
  });

  const seasonality_note = describeSeasonality({ startDate: launchDate, durationDays });

  const grossPerSale = aovCents && marginPercent ? Math.round(aovCents * (marginPercent / 100)) : 0;
  // ⚠️ THE PROFIT LINE IS PER RESULT, NOT PER SALE — on a lead campaign these
  // differ by the close rate. A per-sale break-even used as the bar for
  // cost-per-lead grades the same campaign against two different numbers.
  const grossPerResult = resultValue.cents && marginPercent
    ? Math.round(resultValue.cents * (marginPercent / 100))
    : null;
  const expected_unit_economics = {
    aov_cents: aovCents || 0,
    margin_percent: marginPercent || 0,
    gross_per_sale_cents: grossPerSale,
    target_cpa_cents: targetCpaCents,
    expected_profit_per_sale_cents: grossPerSale - targetCpaCents,
    // What ONE result of THIS campaign is worth, and where that number came from.
    result_basis: resultValue.basis,
    value_per_result_cents: resultValue.cents,
    value_per_result_source: resultValue.source,
    break_even_per_result_cents: grossPerResult,
    ltv_cents: null,
    ltv_to_cac_ratio: null,
    cohort_data_available: false,
  };

  return {
    target_cpa_band,
    expected_bands: finalBands,
    profitability_verdict: profitabilityVerdict(profitability, whyValueUnknown(resultValue)),
    expected_unit_economics,
    launch_date: launchDate,
    seasonality_note,
  };
}
