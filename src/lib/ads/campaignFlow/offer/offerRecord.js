/**
 * The promotion this campaign runs, if there is one.
 *
 * ⚠️ AN OFFER IS A PROMOTION THAT COSTS MARGIN. A discount, free shipping, a bundle, a
 * guarantee with a refund cost behind it. Owner call 2026-09-12, after Blot spent seven
 * messages arguing about it: **a free trial, demo, consultation or free quote is NOT an
 * offer.** That is how the business already converts, it is already on their page, it
 * belongs in the ad copy either way, and putting it up as an offer proposes nothing.
 *
 * The distinction is not pedantry, it is arithmetic. An offer changes what a sale is
 * worth, so it moves break-even, which moves the cost per result the whole plan is judged
 * against. A free trial moves none of that. Anything recorded here is a number the
 * strategy has to price around; anything that is not, is copy.
 *
 * ⚠️ IT IS A CAMPAIGN FACT, NOT A BRAND FACT. "20% off through Sunday" is true of this
 * run and nothing else, which is why it lives on the campaign record beside the budget
 * and the goal rather than in the brand kit. Scoped to one product, like every other
 * campaign record.
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_OFFER_KEY = "campaign_offer";
export const OFFER_RECORD_VERSION = 1;

/**
 * The way out, and it is a real answer rather than a skip.
 *
 * ⚠️ MATCHED, NEVER INTERPRETED. The step closes on a fast model reading the reply, and a
 * button whose effect depends on that read is a button that can silently fail and ask the
 * same question again — the loop [[project_intake_quote_gate]] is about. Pressing this
 * settles the step outright with no model call.
 *
 * ⚠️ AND IT MUST NOT COLLIDE WITH THE GAPS STEP'S "Continue without these". Two buttons
 * that read as each other would let an owner clear a step they never looked at.
 */
/**
 * ⚠️ IT SAYS THE ANSWER, NOT "SKIP". It read "Continue without an offer" until the owner
 * pointed out that every tab in the flow began the same way: the one answer most campaigns
 * give was dressed as walking past the question, which is why the step around it kept
 * having to explain that no offer is a fine answer.
 */
export const NO_OFFER_TEXT = "No offer running";
/** The wording this tab used to carry, still on every message sent before it changed. */
const LEGACY_NO_OFFER_TEXTS = Object.freeze([NO_OFFER_TEXT, "Continue without an offer"]);

const normalize = (text) => String(text || "").trim().toLowerCase().replace(/[.!,]+$/, "");

/** Did they press it? Pure. */
export const saidNoOffer = (text) => LEGACY_NO_OFFER_TEXTS.some((t) => normalize(t) === normalize(text));

/**
 * Every wording this tab has ever had, for the readers that must tell it apart from another
 * step's way out. See ownerWentAhead: two tabs that read as each other would let an owner
 * clear a step they never looked at.
 */
export const NO_OFFER_TEXTS = LEGACY_NO_OFFER_TEXTS;

export function readOfferRecord(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_OFFER_KEY];
  if (!record || record.version !== OFFER_RECORD_VERSION) return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

/**
 * Has this step closed?
 *
 * ⚠️ "NO OFFER" IS AN ANSWER AND HAS TO BE STORABLE. A record exists either way — with the
 * promotion they named, or saying there is none. Collapsing the two is how a step asks
 * the same question every turn forever, which is the scar the assets beat already carries.
 */
export const offerSettled = (record) => Boolean(record?.at);

/** The promotion, or null when they said there is none. */
export const currentOffer = (record) => (offerSettled(record) ? record.offer || null : null);

/** One short line for the ad copy and the strategy, or null. */
export const offerText = (record) => currentOffer(record)?.text || null;

export async function persistOffer({
  supabase, userId, conversationId, conversation, productId, offer = null, nowIso,
}) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_OFFER_KEY,
    mutate: () => ({
      version: OFFER_RECORD_VERSION,
      product_id: productId,
      at,
      offer,
    }),
  });
}
