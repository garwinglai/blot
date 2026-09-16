/**
 * The agreed strategy as build_campaign's inputs.
 *
 * The owner agreed one strategy, so the build reads every decision from it instead of
 * from arguments the model types: the plan pipeline's args, one angle entry per ad in
 * strategy order (so a box's ad_index is its ad's position), and the owner's finished
 * ads bound to their own boxes. Pure.
 */

const BUDGET_ORIGIN = Object.freeze({ owner_stated: "user_stated", blot_recommended: "user_deferred" });

/** Drops null and undefined values, so an optional arg is either set or absent. */
const compact = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v != null));

const nonEmpty = (list) => (Array.isArray(list) && list.length ? list : null);

function geoArgs(geo) {
  const g = geo || {};
  return compact({
    geo_scope: g.scope,
    geo_cities: g.scope === "city"
      ? nonEmpty((g.cities || []).map((c) => compact({ name: c.name, region: c.region, country: c.country })))
      : null,
    geo_states: g.scope === "regional" ? nonEmpty(g.states) : null,
    geo_countries: g.scope === "national" || g.scope === "international" ? nonEmpty(g.countries) : null,
    geo_radius_miles: g.scope === "local" ? g.radius_miles : null,
  });
}

function offerArgs(offer) {
  if (!offer) return null;
  return {
    type: offer.type,
    description: offer.description,
    margin_impact_pct_points: offer.margin_impact_pct_points,
    aov_impact_pct: offer.aov_impact_pct,
    new_customer_only: offer.new_customer_only,
    applies_to_ad_index: offer.applies_to_ad_index,
  };
}

export function toBuildInput({ strategy, research = null, productId = null }) {
  const ads = strategy.ads;
  const intake = research?.intake || {};
  const ownerAssetCount = ads.filter((ad) => ad.creative_source === "owner_asset").length;

  const planArgs = compact({
    product_id: productId,
    objective: strategy.objective,
    objective_origin: "user_stated",
    close_rate_pct: strategy.close_rate_pct,
    lead_value_cents: strategy.lead_value_cents,
    lead_destination: strategy.lead_destination,
    daily_budget_cents: strategy.daily_budget_cents,
    budget_origin: BUDGET_ORIGIN[strategy.budget_origin],
    duration_days: strategy.duration_days,
    audience_type: "cold",
    ...geoArgs(strategy.geo),
    stated_cpa_cents: intake.objective === strategy.objective ? intake.stated_cost_per_result_cents : null,
    ad_count: ads.length,
    user_creative_count: ownerAssetCount,
    // Every ad reaching the build has an agreed creative, so all of them are the floor
    // the plan's budget-based ad ceiling may not cut below.
    provided_creative_count: ads.length,
    campaign_goal: intake.goal,
    bid_posture: strategy.bid_posture,
    // Interests travel only when they bind delivery. Under Advantage+ they are a starting
    // point Meta delivers past, so sending them would describe an audience nobody has.
    seed_interests: strategy.audience?.mode === "interest_bound" ? nonEmpty(strategy.audience.interests) : null,
    targeting_reason: strategy.audience?.reason ?? null,
    offer: offerArgs(strategy.offer),
  });

  const angles = ads.map((ad) => ({
    label: ad.angle,
    angle_strategy: ad.angle_strategy,
    buyer_reason: ad.buyer_reason,
    awareness: ad.awareness,
    hook: ad.hook,
    recommended_format: "image",
    ad_count_in_angle: 1,
  }));

  const assetMapping = ads
    .map((ad, i) => (ad.creative_source === "owner_asset" && ad.asset_id
      ? { ad_index: i, source: "library", asset_id: ad.asset_id, use: "drop_in" }
      : null))
    .filter(Boolean);

  return { planArgs, angles, assetMapping };
}
