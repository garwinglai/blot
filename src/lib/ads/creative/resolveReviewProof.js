/**
 * Is there a REAL customer quote this ad could be built around?
 *
 * ⚠️ WHY THIS IS A GATE AND NOT A PROMPT RULE. Both format guides consulted on
 * 2026-08-15 name the testimonial static as a top-performing format, and both say
 * the same thing about what makes it work: specificity. "Lost 11 lbs in 6 weeks"
 * converts, "amazing product" does not. Which means the register is only worth
 * having if the words in it are a real customer's — and a model asked for a
 * specific testimonial with no reviews in front of it will write one, fluently.
 *
 * That failure is the invented founder again, one step worse. A fabricated owner
 * misrepresents the advertiser; a fabricated review misrepresents a CUSTOMER, is
 * a false endorsement, and in most markets is illegal to publish. It is also the
 * defect the validity gate is blindest to: the picture renders perfectly and the
 * quote reads exactly like every other quote.
 *
 * So the shot is removed from the menu unless a real review exists, the same way
 * `the person` is removed without a real photo or consent — structurally, before
 * the art director ever sees the option, rather than as a sentence in a brief
 * that has been shown to lose sentences.
 *
 * There is no consent branch here, deliberately. A generated person is a
 * legitimate creative choice the advertiser can agree to. A generated customer is
 * not a choice anyone can validly make, so there is nothing to ask.
 */

/** Below this a "review" is a rating with no argument in it, and cannot carry an ad. */
const MIN_BODY = 25;
/** Long enough to be specific, short enough to set as display type in a square. */
const MAX_QUOTE = 140;

/**
 * Pull the curated reviews out of the creative context.
 *
 * They arrive as `voice_anchors`, one entry of which is
 * `{ type: "reviews", authority: "high", reviews: [...] }`, already scored and
 * ordered by pickTopReviews. Knowing that shape is kept here so the caller does
 * not have to, and so a change to the anchor format breaks in one place.
 */
export function reviewsFromAnchors(voiceAnchors) {
  if (!Array.isArray(voiceAnchors)) return [];
  const anchor = voiceAnchors.find((a) => a?.type === "reviews");
  return Array.isArray(anchor?.reviews) ? anchor.reviews : [];
}

/**
 * @param {Object} args
 * @param {Array}  [args.reviews] — already curated by pickTopReviews (best first)
 * @returns {{quote: string, attribution: string|null, rating: number|null}|null}
 */
export function resolveReviewProof({ reviews } = {}) {
  if (!Array.isArray(reviews)) return null;

  for (const r of reviews) {
    const body = typeof r?.body === "string" ? r.body.trim() : "";
    if (body.length < MIN_BODY) continue;
    // ⚠️ NEVER PARAPHRASED AND NEVER TRUNCATED MID-SENTENCE. A quote that has been
    // shortened to fit is no longer what the customer said, which is the whole
    // property this register exists to preserve. Too long simply means this review
    // is not the one to build a square ad around, so move to the next.
    if (body.length > MAX_QUOTE) continue;

    const name = typeof r?.reviewer_name === "string" ? r.reviewer_name.trim() : "";
    return {
      quote: body,
      attribution: name || null,
      rating: Number.isFinite(r?.rating) ? r.rating : null,
    };
  }
  return null;
}

/** True when the testimonial register has real words to set. */
export function canQuoteCustomer(proof) {
  return Boolean(proof && typeof proof.quote === "string" && proof.quote.length >= MIN_BODY);
}
