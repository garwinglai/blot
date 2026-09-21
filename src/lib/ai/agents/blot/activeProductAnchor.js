/**
 * The active-product anchor — which product a conversation is "about", carried across turns.
 *
 * Every turn after the first usually says "yes", "go ahead", or "sounds good", with no @-mention in
 * it. The product survives those turns only because it was written to
 * `conversations.metadata.active_product_id` when it WAS named. Everything downstream depends on
 * that write: proposeCampaignPlan falls back to it for `product_id_choice`, which becomes the plan's
 * `product_focus`, which is where the price, the margin and the ad's landing URL come from.
 *
 * ⚠️ THIS LIVES ON ITS OWN BECAUSE THE RULE WAS WRITTEN ONCE AND NEEDED TWICE, AND THE SECOND PLACE
 * SIMPLY DID NOT DO IT. runBlot anchors the product on every turn it handles. The build-method fork
 * used to run INSTEAD of runBlot — no LLM, deterministic prose — and it persisted the user's message
 * with its mentions but never the anchor, while its own comment said "the product they named rides
 * along, so the build path picks up from it rather than re-asking".
 *
 * Live on nomohaus.com 2026-08-29: "Create a campaign for @Ellie Pad" hit the fork, the mention was
 * stored on the message and nowhere else, and every later turn resolved no product. The plan came
 * out with `product_focus: null` — no price, no margin, and NO LANDING URL, so the pre-launch page
 * read had nothing to open and skipped. The visible symptom was a missing page analysis; the cause
 * was three layers up and had nothing to do with pages.
 *
 * That fork is gone — a campaign asked for in chat runs through runBlot like any other turn — but
 * the rule outlives it: a turn that names a product and does not anchor it is the bug. Any path that
 * answers a turn without runBlot has to route through here.
 */

/**
 * Pull bare IDs out of a mentions array. The client persists mentions as bare strings
 * (resolveMentionsFromText shape) but older annotation paths write {id, title} objects — accept both.
 */
export function extractMentionIds(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((m) => (typeof m === "string" ? m : m?.id))
    .filter(Boolean);
}

/**
 * The product this turn anchors on, or null.
 *
 * ⚠️ EXACTLY ONE, NEVER "THE FIRST OF SEVERAL". A turn naming two products is usually a comparison
 * ("@A or @B?"), and silently anchoring the first would lock the conversation onto a product the
 * owner was still choosing between — then build a campaign for it three turns later without ever
 * having said which one it picked. Zero mentions leaves whatever was already anchored in place.
 *
 * @param {Object} [mentions] — the turn's resolved mentions ({ products: [...] })
 * @returns {string|null}
 */
export function resolveTurnProductAnchor(mentions) {
  const ids = extractMentionIds(mentions?.products);
  return ids.length === 1 ? ids[0] : null;
}
