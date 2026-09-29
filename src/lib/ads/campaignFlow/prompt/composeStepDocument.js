/**
 * The message a choice step sends, built from what the turn recorded.
 *
 * ⚠️ WHAT THE OWNER PICKS FROM IS WHAT THE RECORD HOLDS. The angle menu, the concepts and
 * the picture question are each assembled in code (see their renderers), so the ids and
 * tabs the owner answers with always match the record. The model's own text is held back
 * on these steps and goes out only when this returns "", so a turn that just answers a
 * question still answers.
 *
 * ⚠️ ONLY WHAT MOVED THIS TURN. A menu reprinted on every reply is a step that cannot be
 * talked to, so each document renders only when its record changed since `before`, which
 * is read before the stream. The latest step wins: concepts newly chosen show the picture
 * question even when the same turn also put the concepts up.
 *
 * Asking the picture question is recorded here, because asking it is what the images step
 * waits on (see imagesAsked).
 */
import { readCampaignRecords } from "../campaignRecords";
import { conceptsSettled, chosenConcepts } from "../concepts/conceptsRecord";
import { persistImagesAsked } from "../images/imagesRecord";
import { renderAngleOptionsDocument } from "./renderAngleOptionsDocument";
import { renderConceptsDocument } from "./renderConceptsDocument";
import { renderImagesDocument } from "./renderImagesDocument";

/** What the step's records looked like before the model ran. */
export const stepSnapshot = (records) => ({
  anglePick: records?.anglePick?.current || 0,
  concepts: records?.concepts?.current || 0,
  conceptsChosen: conceptsSettled(records?.concepts),
});

export async function composeStepDocument({ io, productId, before, assembles = false }) {
  const now = readCampaignRecords(io.conversation, { productId });

  if (assembles || (!before.conceptsChosen && conceptsSettled(now.concepts))) {
    const concepts = chosenConcepts(now.concepts);
    const doc = renderImagesDocument({
      concepts: now.concepts,
      sharedCount: (now.research?.sections?.creatives?.shared || []).length,
    });
    if (doc) await persistImagesAsked({ ...io, productId, concepts });
    return doc;
  }
  // ⚠️ THE MENU BEFORE THE CONCEPTS. A menu writes its concepts in the same call, so both
  // moved; the menu is the message that holds them. Concepts alone moved only after an
  // owner's own angle, when they are put up on their own.
  if ((now.anglePick?.current || 0) > before.anglePick) {
    return renderAngleOptionsDocument({ anglePick: now.anglePick, concepts: now.concepts, research: now.research });
  }
  if ((now.concepts?.current || 0) > before.concepts) {
    return renderConceptsDocument({ concepts: now.concepts, research: now.research });
  }
  return "";
}
