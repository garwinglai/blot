/**
 * A written ad idea as the draft box the campaign build reads: its angle (argument, words on the
 * image, the whole v2 design) and its agreed copy. The build then draws it on the v2 road
 * (generateOneCreative → renderV2Creative) and binds the copy as written. Pure.
 */
import { ideaToConcept, ideasToOptions } from "./ideasToMenu";

export function ideaToBoxAngle(idea) {
  const concept = ideaToConcept(idea);
  const option = ideasToOptions([idea])[0] || {};
  return {
    label: String(idea?.argument || "").trim(),
    hook: concept.hook,
    buyer_reason: idea?.why || null,
    awareness: option.awareness || null,
    angle_strategy: null,
    tags: concept.tags,
    design: concept.design,
    // A carousel's written cards (carousel/carouselIdea.js); card 1 is the design above.
    ...(Array.isArray(idea?.cards) && idea.cards.length && { cards: idea.cards, recommended_format: "carousel" }),
  };
}

export function ideaToAgreedCopy(idea) {
  const { draft } = ideaToConcept(idea);
  return {
    primary_text: draft.primary_text || "",
    headline: draft.headline || "",
    description: draft.description || "",
    ...(draft.cta ? { cta: draft.cta } : {}),
  };
}

/** The box with the idea written into it. Pure. */
export const withIdea = (box, idea) => ({ ...box, angle: ideaToBoxAngle(idea), agreed_copy: ideaToAgreedCopy(idea) });
