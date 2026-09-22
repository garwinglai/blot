/**
 * What the owner already has to work with, and what each piece is FOR.
 *
 * An image shared in chat says nothing about how it should be used: the same picture can
 * be an ad to run untouched, a layout to rebuild around their own product, or just an
 * idea worth borrowing. Those produce three completely different ads, and until now the
 * only way Blot knew which one was meant was to guess from the message the image arrived
 * with. Owner call 2026-09-21 made it a step: ask, unless they already said.
 *
 * ⚠️ THIS CONVERSATION ONLY, AND DELIBERATELY. `shared_asset_ids` already accumulates
 * every image shared across every turn of this conversation, which covers "they dropped
 * it in at the start and we are only getting to it now". It does NOT reach into their
 * asset library or past campaigns, because the owner ruled that out: an image they
 * uploaded for something else months ago is not an answer to "what do you want to run".
 *
 * ⚠️ THE USE IDS ARE INTERNAL AND MUST NEVER BE SAID OUT LOUD. The brief carries the
 * human wording ("run it as it is", "rebuild it for your product", "take the idea"); this
 * is the key the build reads. Scoped to one product, like every other campaign record.
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_CREATIVES_KEY = "campaign_creatives";
export const CREATIVES_RECORD_VERSION = 1;

/**
 * What an owner can want done with something they shared.
 *
 * ⚠️ A VIDEO CAN ONLY EVER BE `run_as_is`. No image model recreates a clip, so the other
 * two are not offers that can be kept — `applyAssetMapping` forces a video to drop_in
 * whatever the hint says, and offering to "rebuild" one promises an ad that cannot exist.
 */
export const CREATIVE_USES = Object.freeze(["run_as_is", "remake_for_product", "inspiration"]);

/** How each use binds when the ad is built. See applyAssetMapping's vocabulary. */
export const USE_TO_BINDING = Object.freeze({
  run_as_is: { creative_source: "owner_asset", fidelity: null },
  remake_for_product: { creative_source: "owner_reference", fidelity: "exact" },
  inspiration: { creative_source: "owner_reference", fidelity: "inspired" },
});

/**
 * The button that answers the question with "none, make them all".
 *
 * ⚠️ IT IS MATCHED, NOT INTERPRETED. The step closes on a fast model reading the reply,
 * and a button whose effect depends on that read is a button that can silently fail and
 * re-ask — the loop [[project_intake_quote_gate]] is about. Pressing it settles the step
 * outright, with no model call, so the one answer the owner gives with a tap is the one
 * answer that cannot be misread.
 *
 * Two wordings because the owner is in two different positions. Someone who shared
 * nothing is saying they have nothing; someone who shared images is saying not these. A
 * button that put the wrong one of those in their mouth would be a sentence they did not
 * say, sitting in their own transcript.
 */
export const NO_CREATIVES_TEXT = "Generate for me, I have no images to share";
export const SKIP_CREATIVES_TEXT = "Generate all of them for me instead";
const NO_CREATIVES_TEXTS = Object.freeze([NO_CREATIVES_TEXT, SKIP_CREATIVES_TEXT]);

const normalize = (text) => String(text || "").trim().toLowerCase().replace(/[.!,]+$/, "");

/** Did they press one of those buttons? Pure. */
export const saidNoCreatives = (text) =>
  NO_CREATIVES_TEXTS.some((t) => normalize(t) === normalize(text));

export function readCreativesRecord(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_CREATIVES_KEY];
  if (!record || record.version !== CREATIVES_RECORD_VERSION) return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

/**
 * Has this step closed? A record exists either way — with the pieces they chose, or
 * saying they have nothing. "They have nothing" is an answer and has to be storable, or
 * the step reopens every turn and asks again forever.
 */
export const creativesSettled = (record) => Boolean(record?.at);

/** The chosen pieces, or [] — including when the answer was "nothing". */
export const chosenCreatives = (record) => (creativesSettled(record) ? record.images || [] : []);

/** asset_id → use, for the step that writes the ads. */
export function usesByAsset(record) {
  return new Map(chosenCreatives(record).map((i) => [i.asset_id, i.use]));
}

/** How many ads their own material could fill, if every piece were used once. */
export const providedCount = (record) => chosenCreatives(record).length;

export async function persistCreatives({
  supabase, userId, conversationId, conversation, productId, images = [], nowIso,
}) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_CREATIVES_KEY,
    mutate: () => ({
      version: CREATIVES_RECORD_VERSION,
      product_id: productId,
      at,
      images,
    }),
  });
}
