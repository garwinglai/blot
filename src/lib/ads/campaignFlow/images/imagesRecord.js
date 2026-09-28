/**
 * Where each chosen concept's picture comes from, as the owner said.
 *
 * Asked once the concepts are settled, because only then can the owner say "use this ad
 * for 1a, copy that reference for 2b, generate the rest": the question is per ad, and
 * before the ads exist there is nothing to point at. Saved as the owner answers, so a reply
 * covering some of the concepts is kept while the rest are asked about. Settled when every
 * chosen concept has a source. Scoped to one product, like every other campaign record.
 *
 * ⚠️ THE SOURCE IDS ARE INTERNAL AND NEVER SAID OUT LOUD. The message says "run your ad as
 * it is", "copy a reference", "describe it", "Blot makes it".
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_IMAGES_KEY = "campaign_images";
export const IMAGES_RECORD_VERSION = 1;

/**
 * own_ad: a finished ad of theirs runs as it is. reference: an image they shared, or an ad
 * from Research, is rebuilt for this product (`remake_for_product`) or lends its idea
 * (`inspiration`). describe: a new picture made to their own description. generate: Blot
 * designs it from the concept.
 */
export const IMAGE_SOURCES = Object.freeze(["own_ad", "reference", "describe", "generate"]);
export const REFERENCE_USES = Object.freeze(["remake_for_product", "inspiration"]);

/** The tab that answers "make them all". Matched, never interpreted. */
export const GENERATE_ALL_TEXT = "Have Blot generate";

const normalize = (text) => String(text || "").trim().toLowerCase().replace(/[.!,]+$/, "");
export const saidGenerateAll = (text) => normalize(text) === normalize(GENERATE_ALL_TEXT);

export function readImagesRecord(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_IMAGES_KEY];
  if (!record || record.version !== IMAGES_RECORD_VERSION) return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

const idsOf = (concepts) => (concepts || []).map((c) => c.id);
const sameIds = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

/** Has the question been put for THESE concepts? A new pick is a new question. */
export const imagesAsked = (record, concepts) => Boolean(record?.asked_at) && sameIds(record.concept_ids || [], idsOf(concepts));

/** Does every chosen concept have a source? */
export function imagesSettled(record, concepts) {
  const ids = idsOf(concepts);
  if (!ids.length || !imagesAsked(record, concepts)) return false;
  const covered = new Set((record.choices || []).map((c) => c.concept_id));
  return ids.every((id) => covered.has(id));
}

/** The source for one concept, or null while it is unanswered. */
export const imageChoiceFor = (record, conceptId) => (record?.choices || []).find((c) => c.concept_id === conceptId) || null;

export async function persistImagesAsked({ supabase, userId, conversationId, conversation, productId, concepts, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_IMAGES_KEY,
    mutate: () => ({
      version: IMAGES_RECORD_VERSION,
      product_id: productId,
      asked_at: nowIso || new Date().toISOString(),
      concept_ids: idsOf(concepts),
      choices: [],
    }),
  });
}

/** Add what the owner just said to what they said before; a concept answered again takes the new answer. */
export async function persistImageChoices({ supabase, userId, conversationId, conversation, choices, nowIso }) {
  if (!choices?.length) return { persisted: false, skipped: "nothing_answered" };
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_IMAGES_KEY,
    mutate: (existing) => {
      if (existing?.version !== IMAGES_RECORD_VERSION) return null;
      const next = new Map((existing.choices || []).map((c) => [c.concept_id, c]));
      for (const c of choices) next.set(c.concept_id, c);
      return { ...existing, choices: [...next.values()], answered_at: nowIso || new Date().toISOString() };
    },
  });
}
