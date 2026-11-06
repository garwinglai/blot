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
  const offer = closed ? record?.offer?.text || null : null;
  /**
   * ⚠️ OWNER CALL 2026-09-29: WHAT THEY ALREADY OFFER IS BLOT'S TO USE. The offer question is
   * only asked about money off (pageDiscount). A free trial, a guarantee or free shipping on
   * their page goes into the ads that it fits, by Blot's own call, and is tagged per ad.
   */
  const alreadyOffers = "What the business already gives a new customer on its page (a free trial, a guarantee, free shipping, a bonus) is yours to use: put it in the ads where it fits that ad, not on every one by default.";
  if (offer) {
    return `[OFFER] The owner confirmed this offer for the campaign: "${offer}". Use it in the ads where it earns its place and never restate it as something else. Where it costs them margin (money off), the strategy prices the campaign around it. ${alreadyOffers}`;
  }
  const declined = closed ? " The owner chose not to run a discount, so no ad mentions money off." : "";
  // ⚠️ CALM, WITH ITS REASON (owner call 2026-11-04): Anthropic's guidance is that current models
  // overreact to alarm wording, and a reason generalises better than a warning.
  return `[OFFER] ${alreadyOffers}${declined} A discount, a bundle or a deadline goes in an ad only when the page shows it, since the business has to honour any offer an ad makes.`;
}
