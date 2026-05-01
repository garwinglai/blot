/**
 * v5 Phase F — Source-inputs drift detection (master §4).
 *
 * Compares plan_data.source_inputs_snapshot against current brandKit +
 * product + pixel values. Returns { drifted, affectedDimensions[] }.
 *
 * Master §4: v1 covers user-initiated changes only. Blot-detected industry
 * mismatch (from observed performance signals) deferred to v1.1+.
 *
 * Comparison dimensions (master §4 verbatim):
 *   - industry        : business_profiles.industry
 *   - sub_niche       : business_profiles.sub_niche
 *   - business_model  : business_profiles.business_model
 *   - aov_cents       : products.aov_cents (or override)
 *   - margin_percent  : business_profiles.profit_margin_percent
 *   - pixel_id        : user_integrations meta pixel id
 *   - geo             : intake/business_profiles geo (countries[])
 *
 * Pure function. Caller passes both shapes.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §4 | confidence: HIGH.
 */

const COMPARABLE_DIMS = [
  "industry", "sub_niche", "business_model",
  "aov_cents", "margin_percent", "pixel_id",
];

function arraysEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return a === b;
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

function geoEqual(a, b) {
  return arraysEqual(a?.countries || [], b?.countries || [])
      && arraysEqual(a?.states || [], b?.states || []);
}

export function detectInputDrift({ snapshot, current } = {}) {
  if (!snapshot || !current) return { drifted: false, affectedDimensions: [] };
  const affected = [];

  for (const dim of COMPARABLE_DIMS) {
    if ((snapshot[dim] ?? null) !== (current[dim] ?? null)) affected.push(dim);
  }

  if (!geoEqual(snapshot.geo, current.geo)) affected.push("geo");

  return { drifted: affected.length > 0, affectedDimensions: affected };
}
