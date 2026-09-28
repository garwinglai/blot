/**
 * The promotion this campaign runs, told to the steps that have to act on it.
 *
 * ⚠️ A RECORD NOBODY READS IS A QUESTION ASKED FOR NOTHING. The owner is stopped for one
 * turn to answer this, so the answer has to reach the copy that mentions it and the plan
 * that prices it. This repo already carries the other outcome: a field computed, stamped,
 * and read by nobody (see the benchmark sample floor).
 *
 * ⚠️ "NO PROMOTION" IS ALSO WORTH SAYING. Rendering nothing for it leaves the ads step
 * unable to tell "they said no" from "nobody asked", and the difference decides whether a
 * discount may be invented into a hook.
 */
export function renderOfferBlock(record, { settled = null } = {}) {
  const closed = settled ?? Boolean(record?.at);
  if (!closed) return "";
  const offer = record?.offer?.text || null;
  return offer
    ? `[OFFER] This campaign runs the offer the owner confirmed: "${offer}". Put it in the ads where it earns its place and never restate it as something else. Where it costs them margin (money off, a bonus, free shipping), the strategy prices the campaign around it; a free trial or a demo costs none.`
    : "[OFFER] No offer runs with this campaign. ⚠️ Do NOT invent a discount, a bundle, free shipping or a deadline: an offer in an ad is one the business then has to honour. What the business already advertises, like a free trial, can still appear in the copy.";
}
