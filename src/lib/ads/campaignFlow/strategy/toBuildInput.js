/**
 * The agreed strategy as build_campaign's inputs.
 *
 * The owner agreed one strategy, so the build reads every decision from it instead of
 * from arguments the model types: the plan pipeline's args, one angle entry per ad in
 * strategy order (so a box's ad_index is its ad's position), and the owner's finished
 * ads bound to their own boxes. Pure.
 *
 * ⚠️ ONE ENTRY PER AD, EVEN THOUGH AN ANGLE CAN CARRY SEVERAL. Ads arguing one angle
 * repeat its label here, and `ad_count_in_angle` stays 1 because it is a BOX COUNT —
 * `seedCreativesFromAngles` emits that many boxes per entry, in order. Collapsing this to
 * one entry per angle with a count of N would hand every ad in the angle the first one's
 * hook and picture direction, since those live on the entry. The grouping is read off the
 * repeated label instead, which is also how `bridgeToExperiments` builds one experiment
 * per angle and how the ad namer knows to break ties inside one.
 */
import { resolveBuildableFormat } from "@/lib/ads/creative/videoAdsEnabled";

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
    // The customer list the strategy chose travels as the pipeline's "warm" list: the
    // builder excludes it from prospecting and, when the strategy asked for one, targets it
    // with a retention ad set. No list is a real choice too, and stays cold.
    audience_type: strategy.structure?.customer_list_id ? "warm" : "cold",
    customer_list_id: strategy.structure?.customer_list_id ?? null,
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
    // What the ad is made of. The picture picks the generated layout (techniqueFor) and the
    // set is stamped on the live ad, so results pool by it (creativeTags.js).
    tags: ad.tags || null,
    // The whole ad as its concept drew it (creative/v2). Present, the render draws it by kind.
    ...(ad.design ? { design: ad.design } : {}),
    // A carousel only when the writer made it one and the switch is on (resolveBuildableFormat).
    recommended_format: resolveBuildableFormat(ad.design?.carousel ? "carousel" : "image"),
    ad_count_in_angle: 1,
  }));

  /**
   * The owner's own pictures, bound to the boxes that use them.
   *
   * ⚠️ owner_reference WITH AN asset_id USED TO BIND NOTHING AT ALL. Only owner_asset was
   * mapped here, and `researchReferenceMapping` covers only the OTHER reference case (an
   * Ad Library ad dragged in, which has no assets row and travels by url). So an image
   * the owner shared and asked to have rebuilt around their product fell through both,
   * reached `applyAssetMapping` as nothing, and the box quietly generated from scratch —
   * exactly the silent drop that function's own comments warn about. It never surfaced
   * before because nothing could ask for that use; the assets step now can.
   *
   * `use` is applyAssetMapping's vocabulary: drop_in publishes the file untouched,
   * replicate keeps the layout and swaps in their brand and words, like_this restages the
   * idea.
   *
   * The use is what the owner said at the images step, carried on the ad as reference_use.
   * One with none restages rather than replicates: copying a layout is the stronger claim
   * and has to have been asked for.
   */
  const assetMapping = ads
    .map((ad, i) => {
      if (!ad.asset_id) return null;
      if (ad.creative_source === "owner_asset") return { ad_index: i, source: "library", asset_id: ad.asset_id, use: "drop_in" };
      if (ad.creative_source === "owner_reference") {
        const use = ad.reference_use === "remake_for_product" ? "replicate" : "like_this";
        return { ad_index: i, source: "library", asset_id: ad.asset_id, use };
      }
      return null;
    })
    .filter(Boolean);

  return { planArgs, angles, assetMapping };
}
