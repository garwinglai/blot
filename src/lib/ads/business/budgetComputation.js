/**
 * Deterministic budget breakdown from a total budget amount.
 * Computes daily budget, recommended duration, and estimated reach.
 */

import { getBudgetTier } from "./tiers";
import { BENCHMARKS, getEffectiveBenchmarks } from "@/playbooks/benchmarks";

/** Duration tiers based on total budget. */
const DURATION_BY_TOTAL = [
  { maxCents: 29999, days: 7 },
  { maxCents: 69999, days: 14 },
  { maxCents: 199999, days: 21 },
  { maxCents: Infinity, days: 30 },
];

/**
 * Compute budget breakdown from a total budget.
 * @param {number} totalCents - Total budget in cents
 * @param {Object} [industryBenchmarks] - Optional industry-specific benchmarks
 * @returns {{ dailyCents: number, durationDays: number, estimatedReachLow: number, estimatedReachHigh: number, budgetTier: string }}
 */
export function computeBudgetBreakdown(totalCents, industryBenchmarks) {
  const eff = getEffectiveBenchmarks(industryBenchmarks);
  const { days: durationDays } = DURATION_BY_TOTAL.find((t) => totalCents <= t.maxCents);
  const dailyCents = Math.round(totalCents / durationDays);
  const impressionsLow = Math.round((totalCents / eff.CPM_HIGH_CENTS) * 1000);
  const impressionsHigh = Math.round((totalCents / eff.CPM_LOW_CENTS) * 1000);

  return {
    dailyCents,
    durationDays,
    estimatedReachLow: impressionsLow,
    estimatedReachHigh: impressionsHigh,
    budgetTier: getBudgetTier(dailyCents),
  };
}

/**
 * Parse free-form budget text into structured data.
 * @param {string} input - e.g. "$100/day", "$500 total", "$500"
 * @returns {{ valid: boolean, cadence?: string, dailyCents?: number, durationDays?: number, totalCents?: number, rawCents?: number }}
 */
export function parseBudgetInput(input) {
  const cleaned = (input || "").trim();
  const dollarMatch = cleaned.match(/\$?([\d,]+(?:\.\d{1,2})?)/);
  if (!dollarMatch) return { valid: false };
  const dollars = parseFloat(dollarMatch[1].replace(/,/g, ""));
  const cents = Math.round(dollars * 100);

  const isDaily = /\/\s*day|per\s*day|daily|every\s*day|each\s*day|a\s*day/i.test(cleaned);
  const isTotal = /total|overall|altogether/i.test(cleaned);
  const daysMatch = cleaned.match(/(\d+)\s*days?/i);
  const explicitDays = daysMatch ? parseInt(daysMatch[1]) : null;

  if (isDaily || explicitDays) {
    return { valid: true, cadence: "daily", dailyCents: cents, durationDays: explicitDays || 14 };
  }
  if (isTotal) {
    const breakdown = computeBudgetBreakdown(cents);
    return { valid: true, cadence: "lifetime", totalCents: cents, dailyCents: breakdown.dailyCents, durationDays: breakdown.durationDays };
  }
  return { valid: true, cadence: "ambiguous", rawCents: cents };
}

const MIN_DAILY_CENTS = 500; // $5/day floor

/**
 * Given a total budget, returns 2-3 duration options centered around the recommended duration.
 * @param {number} totalCents - Total budget in cents
 * @returns {Array<{ days: number, dailyCents: number, recommended: boolean, label: string }>}
 */
export function computeDurationOptions(totalCents) {
  const { durationDays: recommended } = computeBudgetBreakdown(totalCents);
  const durations = [7, 14, 21, 30];
  const recIdx = durations.indexOf(recommended);
  let candidates;
  if (recIdx <= 0) candidates = durations.slice(0, 3);
  else if (recIdx >= durations.length - 1) candidates = durations.slice(-3);
  else candidates = [durations[recIdx - 1], durations[recIdx], durations[recIdx + 1]];

  const labels = { 7: "Quick test", 14: "Standard run", 21: "Extended run", 30: "Full month" };
  return candidates
    .filter((d) => Math.round(totalCents / d) >= MIN_DAILY_CENTS)
    .map((d) => ({
      days: d,
      dailyCents: Math.round(totalCents / d),
      recommended: d === recommended,
      label: labels[d],
    }));
}

/**
 * Compute budget breakdown from a daily budget (reverse direction).
 * @param {number} dailyCents - Daily budget in cents
 * @param {number} [durationDays=14] - Campaign duration in days
 * @param {Object} [industryBenchmarks] - Optional industry-specific benchmarks
 */
export function computeBudgetFromDaily(dailyCents, durationDays = 14, industryBenchmarks) {
  const eff = getEffectiveBenchmarks(industryBenchmarks);
  const totalCents = dailyCents * durationDays;
  const impressionsLow = Math.round((totalCents / eff.CPM_HIGH_CENTS) * 1000);
  const impressionsHigh = Math.round((totalCents / eff.CPM_LOW_CENTS) * 1000);

  return {
    totalCents,
    dailyCents,
    durationDays,
    estimatedReachLow: impressionsLow,
    estimatedReachHigh: impressionsHigh,
    budgetTier: getBudgetTier(dailyCents),
  };
}
