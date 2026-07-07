/**
 * Ads per ad set — how many distinct creative ads to produce for one ad set.
 *
 * Driven by TWO ceilings; take the tighter of the two:
 *
 *   1. Budget ceiling (byBudget):
 *      Each ad needs ~$5–15/day of effective spend to be fairly tested during
 *      learning. Tiered lookup table. OPINION per-tier integers (agency
 *      convention), FACT that smaller ad-set spend = fewer ads.
 *
 *   2. Signal ceiling (bySignal):
 *      Each ad needs ~50 conversions over ~30 days to be evaluable. At high
 *      target CPAs, even a large budget produces too few conversions to
 *      spread across many ads — starving each ad's signal. Formula:
 *          monthlyConversions = (dailySpend × 30) / targetCpa
 *          bySignal = floor(monthlyConversions / 50)
 *
 * Minimum: 2 ads — a HARD VALIDITY floor, not an opinion. You cannot A/B test
 * with one ad (there's nothing to compare), so 2 is the least a real test can
 * be. Above the floor the count is decided by the economics here (budget + the
 * AOV-derived target CPA). Meta's "~3+ for creative diversity" is guidance the
 * count naturally leans toward when budget + signal support it, NOT a forced
 * minimum — a thin budget or scarce-conversion product correctly tests 2.
 *
 * Maximum: 30 ads (our table cap). Meta's hard cap per ad set is 50; the
 * 20-ad headroom reserves capacity for Phase 9 winner-variant generation
 * without hitting the ceiling mid-campaign.
 *
 * Pure function. No I/O. No external calls.
 */

import { MIN_CONVERSIONS_PER_AD, PLATFORM_MAX_ADS_PER_AD_SET } from "./computeTestSize";

const MIN_ADS = 2;
const WEEKLY_EVENT_TARGET_PER_AD = 50;  // ~50 conversions per ad per month
const MONTH_DAYS = 30;

/**
 * Readable ad ceiling — the SINGLE source of "how many ads the signal can read",
 * shared with the chat facts (computeTestSize). Each ad needs ~25 conversions
 * over the FLIGHT to read as a winner (significance floor). So chat's
 * max_ads_for_signal and the plan's clamp CANNOT disagree. Returns null when
 * spend/CPA are unknown (caller falls back to Meta's platform cap).
 */
export function readableAdCeiling({ dailyAdSetSpendCents, targetCpaCents, durationDays = 14 }) {
  const spend = Number(dailyAdSetSpendCents);
  const cpa = Number(targetCpaCents);
  const days = Math.max(1, Number(durationDays) || 14);
  if (!Number.isFinite(spend) || spend <= 0 || !Number.isFinite(cpa) || cpa <= 0) return null;
  const projectedConversions = (spend * days) / cpa;
  return Math.max(1, Math.min(PLATFORM_MAX_ADS_PER_AD_SET, Math.floor(projectedConversions / MIN_CONVERSIONS_PER_AD)));
}

/**
 * Clamp a DECIDED ad count (Blot's, or a user-named number) to physical
 * validity: floor 1 (an honest single ad beats a starved two-ad "test" — NO
 * forced minimum of 2) and a readable ceiling (the most ads the budget can each
 * give enough signal to read; falls back to Meta's per-ad-set cap when unknown).
 *
 * This is THE one clamp for a decided count — both the plan's ad-set sizing
 * (computeAdsPerAdSet) and proposePlanDocument's final override call it, so the
 * "honor the decision, don't force 2" rule can't drift between the two places
 * (it did once: the override reimplemented it with Math.max(2) and clobbered a
 * legitimately-decided single ad — the 1-vs-2 bug).
 *
 * A `floorAdCount` (the number of ads the user PROVIDED a creative for) is a
 * non-negotiable minimum: those ads must exist, so the floor OVERRIDES the
 * readability ceiling (but never Meta's platform cap). Without a floor (the
 * default 0) behavior is unchanged — floor collapses to the standard 1.
 *
 * @param {{ decided:number, ceiling?:number|null, floorAdCount?:number }} params
 * @returns {number|null} clamped count, or null when `decided` isn't a positive number
 */
export function clampDecidedAdCount({ decided, ceiling = null, floorAdCount = 0 }) {
  const n = Number(decided);
  if (!Number.isFinite(n) || n <= 0) return null;
  const c = Number(ceiling);
  const readabilityCap = Number.isFinite(c) && c > 0 ? c : PLATFORM_MAX_ADS_PER_AD_SET;
  const floor = Number.isFinite(Number(floorAdCount)) && floorAdCount > 0 ? Math.round(floorAdCount) : 0;
  // Decided count, capped by readability; then the provided-creative floor lifts
  // it back up (readability can't delete a creative the user supplied). Meta's
  // platform cap is the one hard ceiling nothing crosses.
  const decidedCapped = Math.min(Math.round(n), readabilityCap);
  return Math.min(PLATFORM_MAX_ADS_PER_AD_SET, Math.max(1, floor, decidedCapped));
}

/**
 * Physical delivery ceiling — the most ads this ad-set spend can each fund with
 * enough daily budget to actually deliver during learning. This is the bound on a
 * DECIDED count (Blot's / the user's): Blot can run more ads than read cleanly for
 * a directional read, but never more than the budget can physically deliver.
 * Returns null when spend is unknown → the caller falls back to Meta's platform cap.
 */
export function physicalAdCeiling(dailyAdSetSpendCents) {
  const spend = Number(dailyAdSetSpendCents);
  if (!Number.isFinite(spend) || spend <= 0) return null;
  return byBudgetCeiling(spend);
}

/**
 * Budget ceiling — picked to ensure each ad gets ~$5–15/day effective spend.
 * Integers chosen at the top of each published agency range for Andromeda
 * diversity rewards, except the top tier which caps at 30 for headroom.
 */
function byBudgetCeiling(dailyAdSetSpendCents) {
  if (dailyAdSetSpendCents < 2500)   return 3;   // <$25/day
  if (dailyAdSetSpendCents < 5000)   return 5;   // $25–50
  if (dailyAdSetSpendCents < 10000)  return 10;  // $50–100
  if (dailyAdSetSpendCents < 25000)  return 15;  // $100–250
  if (dailyAdSetSpendCents < 50000)  return 25;  // $250–500
  return 30;                                     // $500+
}

/**
 * Signal ceiling — how many ads can realistically be evaluated given the
 * conversion density implied by (spend ÷ targetCpa).
 */
function bySignalCeiling(dailyAdSetSpendCents, targetCpaCents) {
  if (!Number.isFinite(targetCpaCents) || targetCpaCents <= 0) return Infinity;
  const monthlyConversions = (dailyAdSetSpendCents * MONTH_DAYS) / targetCpaCents;
  return Math.floor(monthlyConversions / WEEKLY_EVENT_TARGET_PER_AD);
}

/**
 * @param {Object} params
 * @param {number} params.dailyAdSetSpendCents — integer cents per day on this ad set
 * @param {number} params.targetCpaCents — target CPA for this campaign/product
 * @param {number} [params.durationDays=14] — flight length, for the readable ceiling
 * @param {number|null} [params.chosenAdCount=null] — the strategist's DECIDED ad
 *   count. When present, Blot owns the number (like a real media buyer): it's
 *   honored, bounded ONLY by physical readability (each ad still clears the
 *   significance floor) + Meta's 50-ad cap — no arbitrary tier table, no forced
 *   minimum of 2. When absent (deterministic path), the legacy tier+signal
 *   default below runs unchanged (golden-locked).
 * @returns {number} integer ads for this ad set
 */
export function computeAdsPerAdSet({ dailyAdSetSpendCents, targetCpaCents, durationDays = 14, chosenAdCount = null }) {
  const spend = Number(dailyAdSetSpendCents);
  const cpa = Number(targetCpaCents);

  // ── Strategist decided → honor it, clamped only to PHYSICAL delivery ──────
  // Blot owns the count. The bound is what the budget can physically deliver
  // (each ad needs enough daily spend), NOT the clean-read signal ceiling — Blot
  // may deliberately run more ads than read cleanly for a DIRECTIONAL read (Meta
  // allocates across them in one ad set). The readable ceiling is a REFERENCE Blot
  // reasons over (surfaced in chat + the brief), never a silent reducer here.
  if (chosenAdCount != null && Number.isFinite(chosenAdCount) && chosenAdCount > 0) {
    const ceiling = physicalAdCeiling(dailyAdSetSpendCents);
    return clampDecidedAdCount({ decided: chosenAdCount, ceiling });
  }

  // ── No decision (deterministic path) → legacy default, unchanged ──────────
  if (!Number.isFinite(spend) || spend <= 0) return MIN_ADS;

  const byBudget = byBudgetCeiling(spend);
  const bySignal = bySignalCeiling(spend, cpa);

  // Take the tighter constraint, then enforce the floor.
  return Math.max(MIN_ADS, Math.min(byBudget, Math.max(MIN_ADS, bySignal)));
}
