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
 * A Research ad has no library row, so an ad copying one is bound by url. References are
 * handed out in ad order, and the first one covers any ad past the end of the list.
 */
function researchReferenceMapping(ads, referenceUrls) {
  let next = 0;
  return ads
    .map((ad, i) => {
      if (ad.creative_source !== "owner_reference" || ad.asset_id) return null;
      const url = referenceUrls[next++] || referenceUrls[0];
      return url ? { ad_index: i, source: "reference", asset_id: null, url, use: "like_this" } : null;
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
export function seedStrategyBoxes({ record, angles, assetMapping, referenceUrls = [], planLandingUrl = null, drafts = {} }) {
  const ads = currentStrategy(record).strategy.ads;
  const mapping = [...assetMapping, ...researchReferenceMapping(ads, referenceUrls)];
  const { boxes: bound } = applyAssetMapping(seedCreativesFromAngles({ angles, planLandingUrl }), mapping);

  const boxes = bound.map((box) => ({
    ...box,
    /**
     * ⚠️ THE PICTURE THE OWNER ACTUALLY READ. Drafted at the ads step by the real art
     * director and approved there, so it is written on as `approved_scene` —
     * `generateOneCreative` uses that text as the prompt and skips art direction
     * entirely. Without this the approved prompt would be shown, agreed, and then
     * thrown away for a fresh one at render time, which is the exact scar
     * `propose_ad_scenes` was deleted over, rebuilt.
     *
     * Absent for an ad whose draft did not come back, and for one running the owner's
     * own finished picture — both of which art-direct (or don't) as they do today.
     */
    ...(drafts[box.ad_index]?.image_prompt
      ? {
        approved_scene: {
          scene: drafts[box.ad_index].image_prompt,
          /**
           * ⚠️ AND THE WORDS, OR THE BOX RECORDS THE WRONG ONES. This carried only the
           * scene, so `approved_scene.on_image_text` was null, `pictureWordsForBox` fell
           * back to the ad's HOOK, and the box recorded the hook as what the picture says
           * while the picture said the drafted line. Harmless to what rendered (an
           * approved scene is its own authority) and wrong on every redraw after.
           */
          on_image_text: drafts[box.ad_index].overlay_text || null,
          drafted_at: new Date().toISOString(),
        },
      }
      : {}),
    agreed_copy: {
      primary_text: ads[box.ad_index].primary_text,
      headline: ads[box.ad_index].headline,
      // ⚠️ THE DESCRIPTION IS AGREED NOW TOO (owner call 2026-09-21). It used to be the one
      // line of the ad written by a different pass at a different time, so the three lines
      // of one ad were argued by two minds — the support line could reinforce something the
      // primary text had not claimed. One brain writes the whole ad at the ads step, and
      // the owner approves all of it before a picture is paid for.
      description: ads[box.ad_index].description,
    },
  }));
  return { boxes, mapping };
}
