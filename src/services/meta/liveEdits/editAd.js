/**
 * An ad's name and its copy, changed on an ad that is already running.
 *
 * ⚠️ META SWAPS THE CREATIVE, IT DOES NOT EDIT ONE, AND SO DOES ADS MANAGER. Changing a
 * headline builds a fresh creative from the live one with that line replaced and re-points
 * the SAME ad at it, which is why the ad keeps its id, its comments and its reactions. The
 * spec surgery is pure and tested (lib/ads/meta/liveCreativeEdit); this is the IO.
 *
 * ⚠️ IT GOES BACK INTO REVIEW AND THE AD SET RE-LEARNS. Both are real costs and the card
 * says so before the save. Per feedback_no_hard_blocks: stated, never blocked.
 *
 * ⚠️ THE IDENTITY RIDES ALONG IN THE SPEC, WHICH IS WHY THE WHOLE SPEC IS COPIED. Rebuilding
 * a creative from the changed field alone would drop the Page, the Instagram account and the
 * image hash, and the ad would come back posting as somebody else.
 */

import { createCreative, getAdCreative, updateAd } from "@/services/meta/ads/write";
import { applyCreativeEdit, creativeEditRefusal, readCreativeField, CREATIVE_FIELDS } from "@/lib/ads/meta/liveCreativeEdit";

/**
 * @param {Object} p
 * @param {(key: string, state: string) => void} [p.onStage] — reports each Meta call as it
 *   starts (LIVE_AD_EDIT_STEPS), for the Setup tab's checklist
 */
export async function executeEditAd({ accessToken, adAccountId, entity_id, actionParams, onStage = () => {} }) {
  const { edit } = actionParams || {};

  if (edit === "name") {
    const name = String(actionParams.name || "").trim();
    if (!name) throw new Error("An ad needs a name. Give it one and save again.");
    await updateAd(accessToken, entity_id, { name });
    return { edit, name };
  }

  if (edit !== "copy") throw new Error(`Unsupported ad edit: ${edit}`);

  const field = String(actionParams.field || "");
  if (!CREATIVE_FIELDS.includes(field)) throw new Error(`Unsupported ad copy field: ${field}`);

  onStage("read", "active");
  const creative = await getAdCreative(accessToken, entity_id);
  const refusal = creativeEditRefusal(creative);
  if (refusal) throw new Error(refusal);

  const spec = creative.object_story_spec;
  const previous = readCreativeField(spec, field);
  const nextSpec = applyCreativeEdit(spec, field, actionParams.value);
  if (JSON.stringify(nextSpec) === JSON.stringify(spec)) {
    return { edit, field, unchanged: true };
  }

  // The ad's own account, falling back to the integration's default only when Meta did not
  // return one. Creating the creative on the wrong account is rejected at the attach.
  const account = creative.account_id ? `act_${String(creative.account_id).replace(/^act_/, "")}` : adAccountId;
  onStage("build", "active");
  const { id: creativeId } = await createCreative(accessToken, account, {
    name: creative.name ? `${creative.name} (edited)` : undefined,
    objectStorySpec: nextSpec,
    // ⚠️ THE UTMs TRAVEL TOO. They live on the creative, not the ad, so a replacement built
    // without them silently stops tagging the traffic and the owner's analytics goes quiet
    // the day they fixed a typo.
    urlTags: creative.url_tags || undefined,
    degreesOfFreedomSpec: creative.degrees_of_freedom_spec || undefined,
  });

  onStage("attach", "active");
  await updateAd(accessToken, entity_id, { creativeId });

  // Confirm the ad is actually pointing at the new creative. Meta returning 200 on an ad
  // update that did not take is the failure this whole family of executors guards against.
  onStage("confirm", "active");
  const after = await getAdCreative(accessToken, entity_id);
  const landed = readCreativeField(after?.object_story_spec, field);
  if (after && landed !== readCreativeField(nextSpec, field)) {
    throw new Error("Meta made the new version but the ad is still showing the old one. Try again, or change it in Ads Manager.");
  }
  // `after` rides along (not into the response) so the version record reuses this read
  // instead of asking Meta a fifth time.
  return { edit, field, previous, value: readCreativeField(nextSpec, field), creative_id: creativeId, after_creative: after };
}
