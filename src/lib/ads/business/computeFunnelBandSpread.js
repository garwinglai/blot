/**
 * computeFunnelBandSpread — turn a waterfall layer's per-metric payload
 * into a {low_pct, high_pct} band for the v5 expected_funnel_bands shape.
 *
 * Master §7: each stage's band is the p25/p75 spread of whichever waterfall
 * layer answered. When the answering layer only offers a point estimate
 * (e.g. cross-industry medians at L7), fall back to a synthetic ±15%
 * envelope and tag the result so the caller can downgrade confidence.
 *
 * Pure function. No I/O.
 */

// Source: master §7 p25/p75 spread directly | confidence: HIGH
// Synthetic spread when only point estimate exists. Set to ±15% to stay
// inside the L7 cross-industry confidence envelope without manufacturing
// false precision. | confidence: LOW
const SYNTHETIC_SPREAD_PCT = 0.15;

/**
 * @param {Object} args
 * @param {number|null} args.point - Point estimate (typically median)
 * @param {number|null} args.p25 - 25th percentile if available
 * @param {number|null} args.p75 - 75th percentile if available
 * @returns {{ low_pct: number|null, high_pct: number|null, synthetic: boolean }}
 *   `synthetic: true` when low/high were derived from point ± SYNTHETIC_SPREAD_PCT
 *   rather than from real percentiles. Caller should downgrade confidence one
 *   tier when synthetic.
 */
export function computeFunnelBandSpread({ point, p25, p75 } = {}) {
  const hasReal = isFiniteNumber(p25) && isFiniteNumber(p75) && p75 >= p25;

  if (hasReal) {
    return {
      low_pct: round2(Math.max(0, p25)),
      high_pct: round2(p75),
      synthetic: false,
    };
  }

  if (isFiniteNumber(point) && point >= 0) {
    return {
      low_pct: round2(Math.max(0, point * (1 - SYNTHETIC_SPREAD_PCT))),
      high_pct: round2(point * (1 + SYNTHETIC_SPREAD_PCT)),
      synthetic: true,
    };
  }

  return { low_pct: null, high_pct: null, synthetic: false };
}

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function round2(v) {
  return Math.round(v * 100) / 100;
}
