/**
 * Profitability check — central viability gate for the strategy phase.
 * Asks: at industry-prior performance, will this campaign make money?
 *
 * ⚠️ `aovCents` MEANS "WHAT ONE CONVERSION IS WORTH", NOT "THE PRODUCT'S PRICE",
 * and the difference was invisible for as long as only SALES campaigns used
 * this. A conversion IS a sale on SALES; on LEADS it is a lead, worth the sale
 * times the rate leads close. Passing a product price here for a lead campaign
 * books every signup as a paying customer — live 2026-08-19 that turned 8
 * signups into $473 and flipped the verdict from unviable to "tight".
 *
 * Callers resolve the value with valuePerResult() and pass the result. This
 * function stays objective-blind on purpose: it does funnel arithmetic, and the
 * question of what a result is worth belongs one level up, where the answer can
 * be "we don't know, go and ask".
 *
 * Both jobs the value does come out right once it is the correct unit:
 *   revenue        = conversions × valuePerResult
 *   break-even CPA = valuePerResult × margin
 * The second is exactly the analyzer's own lead formula (gross per sale × close
 * rate), so plan-time and analysis-time finally agree.
 *
 * The math:
 *   impressions   = (totalSpend × 1000) / cpm
 *   clicks        = impressions × (ctr / 100)
 *   conversions   = clicks × (cvr / 100)
 *   revenue       = conversions × valuePerResult
 *   grossProfit   = revenue × (margin / 100)
 *   netProfit     = grossProfit − totalSpend
 *   projectedRoas = revenue / totalSpend
 *   breakEvenRoas = 100 / margin
 *
 * Verdict (with a 15% buffer to avoid declaring "profitable" on a knife-edge):
 *   green  if projectedRoas ≥ breakEvenRoas × 1.15
 *   amber  if within ±15% of breakEvenRoas
 *   red    if projectedRoas < breakEvenRoas × 0.85
 *
 * Important: ROAS is independent of total budget — it's a ratio of revenue
 * to spend, and revenue scales linearly with spend. Raising the budget does
 * NOT improve the verdict. The only levers are AOV (price), margin, CPM
 * (audience cost), CTR (creative quality), and CVR (landing page / offer fit).
 *
 * Returns null if any required input is missing — caller decides what to render.
 */

import { getAverageSeasonalityForRange } from "./seasonality";
import { grossOfTax } from "./marketProfile";
import { formatMoney } from "@/lib/utils/money";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "./mathHelpers";

/** Buffer above break-even ROAS to count as "comfortably profitable" (green). */
const VERDICT_BUFFER = 0.15;

/**
 * @typedef {Object} ProfitabilityInputs
 * @property {number} [valuePerResultCents] - What ONE conversion is worth, from valuePerResult(). Preferred.
 * @property {number} [aovCents] - Legacy name for the same thing. Correct only when a conversion is a sale.
 * @property {number} marginPercent - Gross margin percent (0–100)
 * @property {number} cpmCents - Cost per 1,000 impressions in cents
 * @property {number} ctrPct - Click-through rate as a percent (e.g. 1.8 for 1.8%)
 * @property {number} cvrPct - Conversion rate as a percent (e.g. 1.5 for 1.5%)
 * @property {number} dailyBudgetCents - Daily budget in cents
 * @property {number} durationDays - Campaign duration in days
 *
 * @typedef {"green" | "amber" | "red"} Verdict
 *
 * @typedef {Object} ProfitabilityAlternative
 * @property {"raise_price" | "raise_margin" | "better_creative"} type
 * @property {string} description - One-sentence plain-language description
 * @property {number} [newAovCents] - Suggested new AOV (for raise_price)
 * @property {number} [newMarginPercent] - Suggested new margin (for raise_margin)
 *
 * @typedef {Object} ProfitabilityResult
 * @property {Verdict} verdict
 * @property {number} projectedImpressions
 * @property {number} projectedClicks
 * @property {number} projectedConversions
 * @property {number} projectedRevenueCents
 * @property {number} projectedProfitCents
 * @property {number} projectedRoas - Rounded to 2 decimals
 * @property {number} breakEvenRoas - Rounded to 2 decimals
 * @property {number} breakEvenCpaCents
 * @property {number} gapPct - Percent above (+) or below (−) break-even ROAS
 * @property {number} totalSpendCents
 * @property {ProfitabilityAlternative[]} alternatives - Empty when verdict is green
 */

/**
 * @param {ProfitabilityInputs} inputs
 * @returns {ProfitabilityResult | null}
 */
export function computeProfitabilityCheck(inputs) {
  const {
    valuePerResultCents, aovCents, marginPercent, cpmCents, ctrPct, cvrPct,
    dailyBudgetCents, durationDays, launchDate,
    // Both default to the historical behavior: dollars, no tax.
    currency = "USD", tax = null,
  } = inputs || {};
  // The explicit value wins. `aovCents` stays accepted so the many callers that
  // only ever run SALES keep working unchanged — for them the two ARE the same
  // number. A lead-bearing caller passes the resolved value, or passes nothing
  // and gets null, which is the honest outcome rather than a sale-priced guess.
  const resultValueCents = valuePerResultCents ?? aovCents;

  // All inputs are required and must be positive — return null otherwise
  // so the caller can fall back to a "we don't know yet" UI state.
  if (
    !resultValueCents || resultValueCents <= 0 ||
    !marginPercent || marginPercent <= 0 ||
    !cpmCents || cpmCents <= 0 ||
    !ctrPct || ctrPct <= 0 ||
    !cvrPct || cvrPct <= 0 ||
    !dailyBudgetCents || dailyBudgetCents <= 0 ||
    !durationDays || durationDays <= 0
  ) {
    return null;
  }

  const totalSpendCents = dailyBudgetCents * durationDays;

  // Forward-projecting CPM — day-weighted seasonality across the run window.
  // Same campaign in March vs November sees different effective CPM and so
  // can produce different verdicts at identical budgets.
  const { multiplier: seasonMult } = getAverageSeasonalityForRange({
    startDate: launchDate, durationDays,
  });
  const adjustedCpmCents = Math.round(cpmCents * seasonMult);

  // Analytical funnel projections (no intermediate rounding) — these drive
  // the verdict math. Rounding only happens at display time below.
  const impressionsExact = (totalSpendCents * 1000) / adjustedCpmCents;
  const clicksExact = impressionsExact * (ctrPct / 100);
  const conversionsExact = clicksExact * (cvrPct / 100);
  const revenueCentsExact = conversionsExact * resultValueCents;

  // Profit math (analytical)
  const grossProfitCentsExact = revenueCentsExact * (marginPercent / 100);
  const netProfitCentsExact = grossProfitCentsExact - totalSpendCents;

  // ROAS comparison — independent of budget because revenue scales linearly with spend
  const projectedRoas = revenueCentsExact / totalSpendCents;
  // Break-even via the canonical mathHelpers (single source of truth). Inputs are
  // guaranteed positive by the guard above, so these match the prior inline
  // `100 / marginPercent` and `Math.round(aovCents * margin/100)` exactly.
  const breakEvenRoas = calculateBreakEvenROAS(marginPercent);
  const breakEvenCpaCents = calculateBreakEvenCPA(resultValueCents, marginPercent);

  // Verdict — compare projected ROAS to break-even with buffer
  const greenThreshold = breakEvenRoas * (1 + VERDICT_BUFFER);
  const redThreshold = breakEvenRoas * (1 - VERDICT_BUFFER);

  let verdict;
  if (projectedRoas >= greenThreshold) verdict = "green";
  else if (projectedRoas < redThreshold) verdict = "red";
  else verdict = "amber";

  const gapPct = Math.round(((projectedRoas - breakEvenRoas) / breakEvenRoas) * 100);

  const alternatives = verdict === "green"
    ? []
    : computeAlternatives({
        aovCents: resultValueCents, marginPercent, cpmCents: adjustedCpmCents, ctrPct, cvrPct,
        projectedRoas, greenThreshold, currency, tax,
      });

  return {
    verdict,
    // Funnel rounded for display — internally consistent with the analytical math
    projectedImpressions: Math.round(impressionsExact),
    projectedClicks: Math.round(clicksExact),
    projectedConversions: Math.round(conversionsExact),
    projectedRevenueCents: Math.round(revenueCentsExact),
    projectedProfitCents: Math.round(netProfitCentsExact),
    projectedRoas: Math.round(projectedRoas * 100) / 100,
    breakEvenRoas: Math.round(breakEvenRoas * 100) / 100,
    breakEvenCpaCents,
    gapPct,
    totalSpendCents,
    alternatives,
  };
}

/**
 * Profitability projection from a KNOWN cost-per-sale, rather than from the
 * cpm/ctr/cvr funnel. Use this when the conversation has a committed projected
 * CPA (the economics pin — often empirical, e.g. this product's own past
 * campaigns) that should override the industry funnel model. Returns the same
 * shape as computeProfitabilityCheck so every downstream consumer (learning
 * phase, brief, ledger) reads one set of numbers.
 *
 * Impressions/clicks are null — they aren't knowable from a CPA alone, and the
 * funnel that would supply them is exactly the model we're overriding. Callers
 * render "—" for those. alternatives are empty: the CPA is the observed truth,
 * not a funnel to re-lever.
 *
 * @param {Object} p
 * @param {number} p.cpaCents          Committed projected CPA (midpoint), cents
 * @param {number} p.aovCents
 * @param {number} p.marginPercent
 * @param {number} p.dailyBudgetCents
 * @param {number} p.durationDays
 * @returns {ProfitabilityResult | null}
 */
export function computeProfitabilityFromCpa({ cpaCents, aovCents, marginPercent, dailyBudgetCents, durationDays } = {}) {
  if (
    !cpaCents || cpaCents <= 0 ||
    !aovCents || aovCents <= 0 ||
    !marginPercent || marginPercent <= 0 ||
    !dailyBudgetCents || dailyBudgetCents <= 0 ||
    !durationDays || durationDays <= 0
  ) {
    return null;
  }

  const totalSpendCents = dailyBudgetCents * durationDays;
  const conversionsExact = totalSpendCents / cpaCents;
  const revenueCentsExact = conversionsExact * aovCents;
  const grossProfitCentsExact = revenueCentsExact * (marginPercent / 100);
  const netProfitCentsExact = grossProfitCentsExact - totalSpendCents;

  // ROAS from the CPA directly: revenue/spend = (conversions×aov)/(conversions×cpa) = aov/cpa.
  const projectedRoas = aovCents / cpaCents;
  const breakEvenRoas = calculateBreakEvenROAS(marginPercent);
  const breakEvenCpaCents = calculateBreakEvenCPA(aovCents, marginPercent);

  const greenThreshold = breakEvenRoas * (1 + VERDICT_BUFFER);
  const redThreshold = breakEvenRoas * (1 - VERDICT_BUFFER);
  let verdict;
  if (projectedRoas >= greenThreshold) verdict = "green";
  else if (projectedRoas < redThreshold) verdict = "red";
  else verdict = "amber";

  const gapPct = Math.round(((projectedRoas - breakEvenRoas) / breakEvenRoas) * 100);

  return {
    verdict,
    projectedImpressions: null,
    projectedClicks: null,
    projectedConversions: Math.round(conversionsExact),
    projectedRevenueCents: Math.round(revenueCentsExact),
    projectedProfitCents: Math.round(netProfitCentsExact),
    projectedRoas: Math.round(projectedRoas * 100) / 100,
    breakEvenRoas: Math.round(breakEvenRoas * 100) / 100,
    breakEvenCpaCents,
    gapPct,
    totalSpendCents,
    alternatives: [],
    // Provenance so consumers can tell this came from the committed CPA, not
    // the funnel — useful for the brief's "based on your past campaigns" note.
    source: "committed_cpa",
  };
}

/**
 * Generate concrete alternatives that would tip the verdict to green.
 * Up to 3 alternatives, only the realistic ones (within sane bounds).
 *
 * Note: budget changes are intentionally not surfaced — ROAS is a ratio
 * and raising spend doesn't change profitability. The only real levers
 * are price, margin, and creative quality (CTR).
 */
function computeAlternatives({
  aovCents, marginPercent, cpmCents, ctrPct, cvrPct,
  projectedRoas, greenThreshold, currency = "USD", tax = null,
}) {
  const alternatives = [];
  // ⚠️ THIS SUGGESTION IS A SHELF PRICE, SO IT MUST BE RE-GROSSED. Everything
  // upstream works in NET revenue once VAT is confirmed, but the owner sets a
  // tax-INCLUSIVE price in their store. Telling a German seller to "raise price
  // to €35" when their current shelf price is €49 reads as a 29% price CUT.
  const toShelf = (netCents) => grossOfTax(netCents, tax);
  const money = (cents) => formatMoney(cents, currency, { precision: "whole" });

  // Alt 1: raise price (AOV) to reach green
  // Solve: (CTR/100 × CVR/100 × newAov × 1000) / cpm ≥ greenThreshold
  // newAov ≥ (greenThreshold × cpm) / (CTR/100 × CVR/100 × 1000)
  const requiredAovCents = Math.ceil(
    (greenThreshold * cpmCents) / ((ctrPct / 100) * (cvrPct / 100) * 1000)
  );
  if (requiredAovCents > aovCents && requiredAovCents <= aovCents * 3) {
    alternatives.push({
      type: "raise_price",
      label: `Raise price to ${money(toShelf(requiredAovCents))}`,
      description: `up from ${money(toShelf(aovCents))} — covers cost at industry CTR + CVR.`,
      newAovCents: requiredAovCents,
    });
  }

  // Alt 2: improve margin to reach green
  // Solve: greenThreshold = (1 + buffer) × 100 / newMargin ≤ projectedRoas
  // newMargin ≥ (1 + buffer) × 100 / projectedRoas
  const requiredMarginPct = Math.ceil((100 * (1 + VERDICT_BUFFER)) / projectedRoas);
  if (requiredMarginPct > marginPercent && requiredMarginPct <= 95) {
    alternatives.push({
      type: "raise_margin",
      label: `Lift margin to ${requiredMarginPct}%`,
      description: `up from ${marginPercent}% — lower product cost or bundle to add value.`,
      newMarginPercent: requiredMarginPct,
    });
  }

  // Alt 3: better creative (50% CTR lift) — only suggest if it would actually work
  // ROAS scales linearly with CTR, so newRoas = projectedRoas × (newCtr / oldCtr)
  const boostedCtr = ctrPct * 1.5;
  const boostedRoas = projectedRoas * (boostedCtr / ctrPct);
  if (boostedRoas >= greenThreshold) {
    alternatives.push({
      type: "better_creative",
      label: `Test stronger creative`,
      description: `a 50% CTR lift (${ctrPct}% → ${boostedCtr.toFixed(1)}%) flips the math — usually the fastest lever.`,
    });
  }

  return alternatives.slice(0, 3);
}

/**
 * Helper: extract working metric values from an industry benchmarks object.
 * Centralizes the cpm low/high → midpoint conversion so callers don't
 * have to know the schema.
 *
 * @param {Object} benchmarks - Industry benchmarks (curated shape)
 * @returns {{ cpmCents: number | null, ctrPct: number | null, cvrPct: number | null }}
 */
export function extractBenchmarkMetrics(benchmarks) {
  if (!benchmarks) return { cpmCents: null, ctrPct: null, cvrPct: null };

  const cpmCents = benchmarks.cpm_low_cents != null && benchmarks.cpm_high_cents != null
    ? Math.round((benchmarks.cpm_low_cents + benchmarks.cpm_high_cents) / 2)
    : null;

  return {
    cpmCents,
    ctrPct: benchmarks.ctr_pct ?? null,
    cvrPct: benchmarks.conversion_rate_pct ?? null,
  };
}
