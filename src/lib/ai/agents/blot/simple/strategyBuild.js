/**
 * The pure steps build_campaign runs around the plan emit: whether the agreed strategy
 * can be built yet, and the cohort boxes it builds into.
 */

import { seedCreativesFromAngles, applyAssetMapping, applyApprovedScenes } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { unapprovedAdIndexes } from "@/lib/ads/creative/approvedScenes";
import { adLabelList } from "@/lib/ads/creative/adNumbering";
import { currentStrategy, isAgreed } from "@/lib/ads/campaignFlow/strategy/strategyRecord";
import { adsNeedingCreative } from "@/lib/ads/campaignFlow/phase";

const verb = (list, one, many) => (list.length === 1 ? one : many);

/**
 * Why the agreed strategy can't be built yet, as a tool result, or null when it can.
 * Everything else a build needs was checked when the strategy was recorded.
 */
export function refuseBuild(record, scenes = []) {
  if (!isAgreed(record)) {
    return {
      error: "strategy_not_agreed",
      say_to_user: "Nothing was built. The owner hasn't agreed the current strategy. Get their go on it first.",
    };
  }

  const unapproved = unapprovedAdIndexes(
    scenes.filter((s) => s.approved_at),
    adsNeedingCreative(record).map((i) => ({ ad_index: i })),
  );
  if (!unapproved.length) return null;
  const drafted = unapproved.filter((i) => scenes.some((s) => s.ad_index === i && !s.approved_at));
  const undrafted = unapproved.filter((i) => !drafted.includes(i));
  return {
    error: "scenes_not_approved",
    // The index goes back into tools; the label is what Blot says.
    unapproved_ad_indexes: unapproved,
    unapproved_ads_say: adLabelList(unapproved),
    say_to_user: [
      `Nothing was built. ${adLabelList(unapproved)} ${verb(unapproved, "needs", "need")} a picture the owner agreed.`,
      drafted.length
        ? `${adLabelList(drafted)} ${verb(drafted, "is", "are")} drafted and shown, so don't redraft: call confirm_ad_scenes once they say go.`
        : null,
      undrafted.length
        ? `${adLabelList(undrafted)} ${verb(undrafted, "has", "have")} no picture yet: draft with propose_ad_scenes and ask for their go.`
        : null,
      "Then call build_campaign.",
    ].filter(Boolean).join(" "),
  };
}

/**
 * A Research ad has no library row, so an ad copying one is bound by url when its
 * approved scene names no library image. References are handed out in ad order, and
 * the first one covers any ad past the end of the list.
 */
function researchReferenceMapping(ads, sceneByIndex, referenceUrls) {
  let next = 0;
  return ads
    .map((ad, i) => {
      if (ad.creative_source !== "owner_reference" || ad.asset_id) return null;
      const url = referenceUrls[next++] || referenceUrls[0];
      const scene = sceneByIndex.get(i);
      if (!url || scene?.reference_asset_id) return null;
      return { ad_index: i, source: "reference", asset_id: null, url, use: scene?.fidelity === "exact" ? "replicate" : "like_this" };
    })
    .filter(Boolean);
}

/**
 * The boxes for the agreed strategy: one per ad, ad_index = its position.
 *
 * Approved scenes apply only to ads that need a picture, so a scene left at an owner-asset
 * ad's index can't displace their finished ad. The image bindings apply after the scenes,
 * onto boxes the scenes left empty. Every box carries the copy the owner agreed.
 *
 * `missing` lists the ads that need a picture and have no approved scene.
 */
export function seedStrategyBoxes({ record, angles, assetMapping, scenes = [], referenceUrls = [], planLandingUrl = null }) {
  const ads = currentStrategy(record).strategy.ads;
  const needing = new Set(adsNeedingCreative(record));
  const live = scenes.filter((s) => s.approved_at && needing.has(s.ad_index));

  const { boxes: pictured, missing } = applyApprovedScenes(seedCreativesFromAngles({ angles, planLandingUrl }), live);
  const mapping = [...assetMapping, ...researchReferenceMapping(ads, new Map(live.map((s) => [s.ad_index, s])), referenceUrls)];
  const { boxes: bound } = applyAssetMapping(pictured, mapping);

  const boxes = bound.map((box) => ({
    ...box,
    agreed_copy: { primary_text: ads[box.ad_index].primary_text, headline: ads[box.ad_index].headline },
  }));
  return { boxes, mapping, missing: missing.filter((i) => needing.has(i)) };
}
