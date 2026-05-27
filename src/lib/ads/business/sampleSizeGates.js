/**
 * sampleSizeGates — binomial CI floor table for waterfall sample-size gating.
 *
 * Master §6: a metric only earns its layer's confidence label when the
 * underlying denominator clears the CI floor. Below the floor, the layer
 * either falls through or downgrades.
 *
 * Two tiers:
 *   - "smb"  → ±10% CI floor (the v1 gate; small-business reality)
 *   - "tight" → ±3% CI floor (informational; reserved for v1.1+ A/B math)
 */

// Source: master §6 binomial CI math | confidence: HIGH
export const CI_FLOOR_TABLE = Object.freeze({
  // Rate metrics — denominator is the named count.
  hook_rate_pct:        { smb: 300, tight: 3000, denom: "impressions" },
  ctr_pct:              { smb: 500, tight: 5000, denom: "impressions" },
  lpv_rate_pct:         { smb: 100, tight: 1000, denom: "clicks" },
  atc_per_lpv_pct:      { smb: 50,  tight: 500,  denom: "lpvs" },
  purchase_per_atc_pct: { smb: 25,  tight: 200,  denom: "atcs" },

  // Source: unified-bands extension 2026-05-26 — same binomial CI math
  // extrapolated to additional rate metrics in the unified catalog. | confidence: HIGH
  cpm_cents:            { smb: 500, tight: 5000, denom: "impressions" },
  cpc_cents:            { smb: 100, tight: 1000, denom: "clicks" },
  hold_rate_pct:        { smb: 100, tight: 1000, denom: "video_3sec_views" },
  ic_per_atc_pct:       { smb: 50,  tight: 500,  denom: "atcs" },
  purchase_per_ic_pct:  { smb: 25,  tight: 200,  denom: "ics" },

  // Currency / continuous metrics — floor on purchase count for stable mean estimation.
  // Source: practitioner rule of thumb (30 = directional, 100 = confident) | confidence: MODERATE
  aov_cents:            { smb: 30,  tight: 100, denom: "purchases" },
  roas:                 { smb: 25,  tight: 200, denom: "purchases" },
  margin_adjusted_roas: { smb: 25,  tight: 200, denom: "purchases" },
  cpa_cents:            { smb: 25,  tight: 200, denom: "purchases" },

  // Frequency is continuous + time-windowed. Floor is ad count, not a denom count.
  // Source: practitioner rule (≥5 ads with ≥7 days each = directional) | confidence: MODERATE
  frequency_ratio:      { smb: 5,   tight: 20,  denom: "ads_with_7d_window" },
});

// Cost metrics piggy-back on purchase volume per master §6 (CPA confidence
// follows purchase confidence). Source: master §6 | confidence: HIGH
export const COST_METRIC_DENOMS = Object.freeze({
  cpa_cents: "purchases",
  cpm_cents: "impressions",
  cpc_cents: "clicks",
});

/**
 * @param {Object} args
 * @param {string} args.metric - One of CI_FLOOR_TABLE keys
 * @param {number} args.denomCount - The relevant denominator count
 * @param {"smb"|"tight"} [args.tier="smb"] - CI tier
 * @returns {boolean} true if denom clears the floor
 */
export function passesCiFloor({ metric, denomCount, tier = "smb" }) {
  const row = CI_FLOOR_TABLE[metric];
  if (!row) return false;
  const floor = row[tier];
  if (typeof denomCount !== "number" || !Number.isFinite(denomCount)) return false;
  return denomCount >= floor;
}

/**
 * Lookup the floor for a metric × tier. Returns null if metric unknown.
 */
export function ciFloorFor(metric, tier = "smb") {
  const row = CI_FLOOR_TABLE[metric];
  return row ? row[tier] : null;
}
