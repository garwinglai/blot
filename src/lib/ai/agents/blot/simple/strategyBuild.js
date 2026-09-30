/**
 * The pure steps build_campaign runs around the plan emit: whether the strategy can be
 * built yet, and the cohort boxes it builds into.
 */

import { seedCreativesFromAngles, applyAssetMapping } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { currentStrategy } from "@/lib/ads/campaignFlow/strategy/strategyRecord";

/**
 * Why the strategy can't be built yet, as a tool result, or null when it can.
 *
 * One condition now. Everything else a build needs was checked when the strategy was
 * recorded, and the two gates that used to live here went with the steps that set them:
 * the owner's agreement (there is no approval step — the current version is the one that
 * builds) and an approved picture per ad (generation art-directs each ad as it renders,
 * see generateOneCreative).
 */
export function refuseBuild(record) {
  if (currentStrategy(record)) return null;
  return {
    error: "no_strategy",
    say_to_user: "Nothing was built. There is no strategy on record. Call propose_strategy with the whole strategy first, then build.",
  };
}

/**
 * A Research ad has no library row, so an ad copying one is bound by url. The owner named
 * which one at the images step (reference_index); an ad with none takes the next in order.
 */
function researchReferenceMapping(ads, referenceUrls) {
  let next = 0;
  return ads
    .map((ad, i) => {
      if (ad.creative_source !== "owner_reference" || ad.asset_id) return null;
      const url = (Number.isInteger(ad.reference_index) && referenceUrls[ad.reference_index]) || referenceUrls[next++] || referenceUrls[0];
      const use = ad.reference_use === "remake_for_product" ? "replicate" : "like_this";
      return url ? { ad_index: i, source: "reference", asset_id: null, url, use } : null;
    })
    .filter(Boolean);
}

/**
 * The boxes for the recorded strategy: one per ad, ad_index = its position.
 *
 * No scene is set on any of them, on purpose: nothing in chat writes one now, and
 * generateOneCreative art-directs each ad at render time from the angle, hook and copy
 * carried here. The image bindings still apply, so an ad built on the owner's own image
 * gets it. Every box carries the copy the strategy recorded.
 */
export function seedStrategyBoxes({ record, angles, assetMapping, referenceUrls = [], planLandingUrl = null }) {
  const ads = currentStrategy(record).strategy.ads;
  const mapping = [...assetMapping, ...researchReferenceMapping(ads, referenceUrls)];
  const { boxes: bound } = applyAssetMapping(seedCreativesFromAngles({ angles, planLandingUrl }), mapping);

  const boxes = bound.map((box) => ({
    ...box,
    agreed_copy: {
      primary_text: ads[box.ad_index].primary_text,
      headline: ads[box.ad_index].headline,
      // ⚠️ THE DESCRIPTION IS AGREED NOW TOO (owner call 2026-09-21). It used to be the one
      // line of the ad written by a different pass at a different time, so the three lines
      // of one ad were argued by two minds — the support line could reinforce something the
      // primary text had not claimed. One brain writes the whole ad at the ads step, and
      // the owner approves all of it before a picture is paid for.
      description: ads[box.ad_index].description,
      // The button agreed with those lines, when a v2 concept picked one.
      ...(ads[box.ad_index].cta ? { cta: ads[box.ad_index].cta } : {}),
    },
  }));
  return { boxes, mapping };
}
