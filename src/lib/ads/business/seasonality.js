/**
 * Forward-projecting seasonality multiplier for Meta CPM across a campaign's
 * run-window. Built on the v2 funnelBenchmarkPlaybook (2026-05-01) monthly
 * CPM multipliers — Q4 holiday spike is the dominant signal (Nov ×1.41).
 *
 * Plan-time-only multipliers break for any campaign that crosses month
 * boundaries: a 30-day run launched Oct 25 hits both Oct (×1.20) and Nov
 * (×1.41) — using only Oct's multiplier under-projects spend on impressions
 * by ~17%. This module averages the multiplier across the campaign window,
 * day-weighted, so projections stay honest end-to-end.
 *
 * Pure functions. No I/O. UTC-based.
 */

import { SEASON_MULTIPLIERS } from "@/playbooks/funnelBenchmarkPlaybook";

const MONTH_KEYS = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];

/**
 * Multiplier for a single calendar month (0=Jan … 11=Dec).
 * Returns 1.0 when the month is out of range.
 */
export function getMonthlyCpmMultiplier(monthIndex) {
  if (!Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex > 11) return 1.0;
  return SEASON_MULTIPLIERS.monthly_cpm[MONTH_KEYS[monthIndex]] ?? 1.0;
}

/**
 * Day-weighted average multiplier across a campaign's run window. Honest
 * across month boundaries: a campaign Oct 25 → Nov 23 returns
 * (7 × 1.20 + 23 × 1.41) / 30 ≈ 1.36.
 *
 * For ongoing campaigns (durationDays null/undefined), defaults to the
 * single-month multiplier at startDate. The user agreed to plan-time only
 * for v1; if we later support a real "ongoing horizon" projection, the
 * default horizon goes here.
 *
 * @param {Object} args
 * @param {Date|string} args.startDate - Launch date (string parsed as UTC ISO)
 * @param {number} [args.durationDays] - Campaign duration in days; null = ongoing
 * @returns {{ multiplier: number, perMonth: Record<string, number> }}
 *   `multiplier` is the day-weighted average; `perMonth` is the day-count per month
 *   touched (useful for UI explanations).
 */
export function getAverageSeasonalityForRange({ startDate, durationDays } = {}) {
  const start = toDate(startDate);
  if (!start) return { multiplier: 1.0, perMonth: {} };

  const span = Number.isFinite(durationDays) && durationDays > 0 ? Math.floor(durationDays) : 30;
  const perMonth = {};
  let weightedSum = 0;

  for (let i = 0; i < span; i++) {
    const day = new Date(start.getTime());
    day.setUTCDate(day.getUTCDate() + i);
    const m = day.getUTCMonth();
    const key = MONTH_KEYS[m];
    perMonth[key] = (perMonth[key] || 0) + 1;
    weightedSum += getMonthlyCpmMultiplier(m);
  }

  return {
    multiplier: round2(weightedSum / span),
    perMonth,
  };
}

/**
 * Per-day multiplier series. Useful for budget-pacing curves later (currently
 * unused but ships orphaned for the next phase). Returns one entry per day
 * across the run window with the matching CPM multiplier.
 */
export function getDailyMultiplierSeries({ startDate, durationDays } = {}) {
  const start = toDate(startDate);
  if (!start) return [];
  const span = Number.isFinite(durationDays) && durationDays > 0 ? Math.floor(durationDays) : 30;
  const out = [];
  for (let i = 0; i < span; i++) {
    const day = new Date(start.getTime());
    day.setUTCDate(day.getUTCDate() + i);
    out.push({
      date: day.toISOString().slice(0, 10),
      monthKey: MONTH_KEYS[day.getUTCMonth()],
      multiplier: getMonthlyCpmMultiplier(day.getUTCMonth()),
    });
  }
  return out;
}

/**
 * Plain-language note for the plan brief. Returns null when the multiplier
 * is within ±5% of 1.0 — small deviations are noise the user shouldn't see.
 * Full-year cycles average to ~1.03 due to playbook calibration; we don't
 * call those out.
 */
export function describeSeasonality({ startDate, durationDays } = {}) {
  const { multiplier, perMonth } = getAverageSeasonalityForRange({ startDate, durationDays });
  // Tolerance check with floating-point slack — 1.05 (Sep) lands exactly on
  // the 5% boundary and shouldn't trigger a call-out.
  if (Math.abs(multiplier - 1.0) <= 0.0501) return null;
  const direction = multiplier > 1.0 ? "above" : "below";
  const pct = Math.round(Math.abs(multiplier - 1.0) * 100);
  const months = Object.keys(perMonth).map((k) => k.toUpperCase()).join("/");
  return `${months} Meta CPMs run ~${pct}% ${direction} annual average — projections adjusted accordingly.`;
}

function toDate(input) {
  if (!input) return null;
  if (input instanceof Date) return Number.isFinite(input.getTime()) ? input : null;
  const d = new Date(input);
  return Number.isFinite(d.getTime()) ? d : null;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}
