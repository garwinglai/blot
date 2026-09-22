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
    ? `[OFFER] This campaign runs a promotion the owner named: "${offer}". It is theirs, in their words — put it in the ads where it earns its place and never restate it as something else. It costs them margin, so the strategy prices the campaign around it.`
    : "[OFFER] No promotion runs with this campaign. The ads sell at full price. ⚠️ Do NOT invent a discount, a bundle, free shipping or a deadline — a promotion in an ad is one the business then has to honour. A free trial or free consultation they already advertise is not a promotion and belongs in the copy as usual.";
}
