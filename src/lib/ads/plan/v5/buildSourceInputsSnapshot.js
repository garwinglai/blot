/**
 * Build source_inputs_snapshot for v5 plan_data.
 *
 * Master doc Section 4: snapshot is frozen at plan approval. Captures
 * industry, sub_niche, business_model, aov_cents, margin_percent, pixel_id,
 * geo, snapshot timestamp. Drift detection logic (Phase F) compares this
 * against current state.
 *
 * Pure function. Missing inputs produce null (not undefined) so JSON shape
 * stays stable across plans.
 */

export function buildSourceInputsSnapshot({
  industry = null,
  subNiche = null,
  businessModel = null,
  aovCents = null,
  aovProvenance = null,
  marginPercent = null,
  pixelId = null,
  geo = null,
  snapshotAt = null,
} = {}) {
  return {
    industry: industry || null,
    sub_niche: subNiche || null,
    business_model: businessModel || null,
    aov_cents: typeof aovCents === "number" ? aovCents : null,
    // Snapshot the AOV source so drift detection can flag when a plan built
    // on a past-Meta-campaign AOV is being re-evaluated under a new mix.
    aov_provenance: aovProvenance || { source: "product_price" },
    margin_percent: typeof marginPercent === "number" ? marginPercent : null,
    pixel_id: pixelId || null,
    geo: normalizeGeo(geo),
    snapshot_at: snapshotAt || new Date().toISOString(),
  };
}

function normalizeGeo(geo) {
  if (!geo) return { countries: [], states: [] };
  return {
    countries: Array.isArray(geo.countries) ? geo.countries : [],
    states: Array.isArray(geo.states) ? geo.states : [],
  };
}
