/**
 * The message a choice step sends, built from what the turn recorded.
 *
 * ⚠️ WHAT THE OWNER ANSWERS IS WHAT THE RECORD HOLDS. The own-ads, ad-count and picture
 * questions are assembled in code (see their renderers), so the tabs the owner answers with
 * always match the record. The model's own text is held back on these steps and goes out
 * only when this returns "", so a turn that just answers a question still answers. The
 * angles are not here: they are talked through in chat (choose_campaign_angles).
 *
 * ⚠️ ONLY WHAT MOVED THIS TURN. Each document renders only when its record changed since
 * `before`, which is read before the stream.
 *
 * Asking the picture question is recorded here, because asking it is what the images step
 * waits on (see imagesAsked).
 */
import { readCampaignRecords } from "../campaignRecords";
import { conceptsSettled, chosenConcepts } from "../concepts/conceptsRecord";
import { persistImagesAsked } from "../images/imagesRecord";
import { renderImagesDocument } from "./renderImagesDocument";
import { renderOwnAdsDocument } from "./renderOwnAdsDocument";
import { renderAdCountDocument } from "./renderAdCountDocument";
import { persistOwnAdsAsked, persistReconcileAsked, unplacedShared } from "../ownAds/ownAdsRecord";
import { creativePlan } from "../ownAds/creativePlan";
import { PHASES } from "../phase";

/** What the step's records looked like before the model ran. */
export const stepSnapshot = (records) => ({
  anglePick: records?.anglePick?.current || 0,
  concepts: records?.concepts?.current || 0,
  conceptsChosen: conceptsSettled(records?.concepts),
});

export async function composeStepDocument({ io, productId, before, assembles = false, phase = null }) {
  const now = readCampaignRecords(io.conversation, { productId });

  /**
   * The two questions before the angles, each put once and recorded as asked when shown.
   *
   * ⚠️ THE OWN-ADS QUESTION IS WRITTEN BY BLOT ON THE TURN RESEARCH RAN. That turn is the
   * first thing the owner reads after giving their budget and goal, and it owes them a line
   * saying what was read (openingBrief), which an assembled message cannot say. It is still
   * recorded as asked here, so their next message is read as the answer.
   */
  if (phase === PHASES.OWN_ADS && !now.ownAds?.asked_at) {
    await persistOwnAdsAsked({ ...io, productId });
    return assembles ? renderOwnAdsDocument({ research: now.research }) : "";
  }
  if (assembles && phase === PHASES.AD_COUNT) {
    const doc = renderAdCountDocument({ ownAds: now.ownAds, research: now.research });
    const plan = creativePlan({ ownAds: now.ownAds, research: now.research });
    if (doc) await persistReconcileAsked({ ...io, ownCount: plan.own, target: plan.target });
    return doc;
  }

  if (assembles || (!before.conceptsChosen && conceptsSettled(now.concepts))) {
    const concepts = chosenConcepts(now.concepts);
    const doc = renderImagesDocument({
      concepts: now.concepts,
      sharedCount: unplacedShared(now.research, now.ownAds).length,
    });
    if (doc) await persistImagesAsked({ ...io, productId, concepts });
    return doc;
  }
  return "";
}
