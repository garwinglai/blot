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
/** The other way on from the angles (owner call 2026-10-28): talk the pictures through with Blot first. */
export const DISCUSS_IMAGES_TEXT = "Discuss the images together";

const normalize = (text) => String(text || "").trim().toLowerCase().replace(/[.!,]+$/, "");
export const saidGenerateAll = (text) => normalize(text) === normalize(GENERATE_ALL_TEXT);
export const saidDiscussImages = (text) => normalize(text) === normalize(DISCUSS_IMAGES_TEXT);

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
/** `reopen`: ads the owner asked Blot to rethink, whose earlier answer no longer stands. */
export async function persistImageChoices({ supabase, userId, conversationId, conversation, choices, reopen = [], nowIso }) {
  if (!choices?.length && !reopen?.length) return { persisted: false, skipped: "nothing_answered" };
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_IMAGES_KEY,
    mutate: (existing) => {
      if (existing?.version !== IMAGES_RECORD_VERSION) return null;
      const next = new Map((existing.choices || []).map((c) => [c.concept_id, c]));
      for (const c of choices || []) next.set(c.concept_id, c);
      for (const id of reopen || []) next.delete(id);
      // A changed answer is a new matchup, so it waits on a new confirmation.
      return { ...existing, choices: [...next.values()], answered_at: nowIso || new Date().toISOString(), confirmed_at: null };
    },
  });
}

/**
 * The matchup check's tab. Owner call 2026-09-29: once they have shared pictures, a
 * reference or a description, Blot says back which goes with which ad and waits for this
 * before it builds, so a misread never costs a whole build.
 */
export const CONFIRM_BUILD_TEXT = "Confirm and build";

/** "Yes", "looks good", "build it", typed instead of tapped. Short, and nothing else in it. */
const CONFIRMED = /^(yes|yep|yeah|ok|okay|sure|correct|perfect|looks good|looks right|that'?s right|confirm(ed)?|build( it)?|go( ahead)?|do it)( please)?( thanks)?$/;
export const saidConfirmBuild = (text) => normalize(text) === normalize(CONFIRM_BUILD_TEXT) || CONFIRMED.test(normalize(text));

/** Does this set wait on the owner's confirmation? Only when something is theirs. */
export const needsConfirm = (record) => (record?.choices || []).some((c) => c.source !== "generate") && !record?.confirmed_at;

export async function persistImagesConfirmed({ supabase, userId, conversationId, conversation, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_IMAGES_KEY,
    mutate: (existing) => (existing?.version === IMAGES_RECORD_VERSION ? { ...existing, confirmed_at: nowIso || new Date().toISOString() } : null),
  });
}

/**
 * The picker's "Generate N ads": every picture is Blot's, so the question is never asked and
 * there is nothing to confirm. Written as asked and answered in one go.
 */
export async function persistAllGenerate({ supabase, userId, conversationId, conversation, productId, concepts, nowIso }) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_IMAGES_KEY,
    mutate: () => ({
      version: IMAGES_RECORD_VERSION,
      product_id: productId,
      asked_at: at,
      concept_ids: idsOf(concepts),
      choices: idsOf(concepts).map((id) => ({ concept_id: id, source: "generate" })),
      answered_at: at,
      confirmed_at: at,
    }),
  });
}
