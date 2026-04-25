/**
 * Target CPA — the anchor metric for nearly every downstream budget decision.
 *
 * Definition:
 *   Gross margin per order is the most Blot would ever pay to acquire a
 *   customer at break-even. Target CPA reserves a contribution buffer so the
 *   advertiser actually earns on each sale.
 *
 *   target_cpa_cents = aov_cents × (margin_percent / 100) × (1 - bufferPct)
 *
 * Buffer default (0.30):
 *   OPINION. Industry DTC agencies use 20–30%. 30% is the conservative
 *   midpoint and leaves 70% of gross margin as the advertiser's take. Allow
 *   override for users who want to break-even-price (0) or reserve more (0.5).
 *
 * Pure function. No I/O. No external calls.
 */

/**
 * @param {number} aovCents — integer cents, average order value
 * @param {number} marginPercent — 0..100 (e.g. 50 means 50% gross margin)
 * @param {number} [bufferPct=0.30] — 0..1 fraction of gross margin to reserve
 * @returns {number} target CPA in integer cents; 0 when inputs are invalid
 */
export function computeTargetCpa(aovCents, marginPercent, bufferPct = 0.30) {
  const aov = Number(aovCents);
  const margin = Number(marginPercent);
  const buffer = Number(bufferPct);

  if (!Number.isFinite(aov) || aov <= 0) return 0;
  if (!Number.isFinite(margin) || margin <= 0) return 0;
  if (!Number.isFinite(buffer) || buffer < 0 || buffer >= 1) return 0;

  const grossMarginCents = aov * (margin / 100);
  const targetCpa = grossMarginCents * (1 - buffer);
  return Math.floor(targetCpa);
}
