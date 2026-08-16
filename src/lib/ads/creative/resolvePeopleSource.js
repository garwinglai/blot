/**
 * Where does the PERSON in this ad come from — the advertiser's own photo, a
 * generated one they have approved, or a question we still owe them?
 *
 * ⚠️ WHY THIS EXISTS. Dogfooded 2026-08-15 on a real event-design studio: the
 * "the person" register drew a smiling woman in the doorway of a venue and the
 * ad said "We set up. We take down." She does not exist. The studio has no
 * founder photo on file, so the pipeline invented an owner and presented her as
 * one.
 *
 * The register already said "never invent a founder" in plain words. That rule
 * was prose in a long brief and got compressed away, the same way three other
 * rules did that day. And the validity gate could not catch it either: every one
 * of its checks is a RENDERING defect (garbled type, clipped copy, a foreign
 * logo) and this image is rendered perfectly. What is false is the claim, not
 * the pixels — which also makes it the one failure a human reviewer is most
 * likely to approve, because it looks great.
 *
 * ⚠️ THE FIX IS CONSENT, NOT PROHIBITION — owner's call, 2026-08-15. A generated
 * person is perfectly legitimate in an ad when the advertiser has chosen it; what
 * is not legitimate is us deciding that on their behalf and never mentioning it.
 * So this never blocks. It resolves to one of three states and the "ask" state is
 * a question Blot puts to the user ONCE, at the moment a shot actually needs a
 * person — not a checklist item every campaign has to walk past.
 *
 * Pure — no IO, fully unit-testable.
 */

/** Assets tagged as a real, identifiable person belonging to this business. */
export const PEOPLE_CATEGORY = "people";

/**
 * Consent lives on the brand kit (branding.ad_guidance), not on the campaign,
 * because it is a fact about the advertiser rather than about one ad. Asking per
 * campaign would be the "ask exactly once" rule broken in a new place.
 */
export const SYNTHETIC_PEOPLE_KEY = "synthetic_people_ok";

/**
 * @param {Object} args
 * @param {Array<{id, asset_category, source_url, storage_path}>} [args.assets] — the brand kit's assets
 * @param {Object} [args.adGuidance] — branding.ad_guidance, where consent is recorded
 * @returns {{mode: "photo"|"generated"|"ask", asset: Object|null, reason: string}}
 *   photo     — use their own picture of a real person
 *   generated — they have agreed we may generate one
 *   ask       — neither; Blot owes them a question before this shot is drawn
 */
export function resolvePeopleSource({ assets = [], adGuidance = null } = {}) {
  const people = (Array.isArray(assets) ? assets : []).filter(
    (a) => a && a.asset_category === PEOPLE_CATEGORY && !a.is_logo,
  );

  // Their own photo always wins. A real practitioner outperforms a synthetic one
  // and carries no claim we have to stand behind.
  if (people.length > 0) {
    return { mode: "photo", asset: people[0], reason: "advertiser_photo" };
  }

  const consent = adGuidance?.[SYNTHETIC_PEOPLE_KEY];
  if (consent === true) return { mode: "generated", asset: null, reason: "consented" };

  // ⚠️ An explicit NO is not the same as never having been asked, and collapsing
  // them would re-ask someone who already declined. Both resolve to "no person in
  // this shot", but only the unanswered case is a question.
  if (consent === false) return { mode: "ask", asset: null, reason: "declined" };

  return { mode: "ask", asset: null, reason: "never_asked" };
}

/**
 * May a shot that DEPICTS a person be drawn right now?
 *
 * The register menu calls this before offering "the person" (and any other shot
 * whose subject is a human), so an unavailable register is never assigned in the
 * first place. That is the whole point of resolving it here rather than writing
 * the rule into the brief: a register that is never offered cannot be compressed
 * away, ignored, or argued with.
 */
export function canDepictPerson(source) {
  return source?.mode === "photo" || source?.mode === "generated";
}

/**
 * Has Blot already put the question to them?
 *
 * `declined` counts as answered. Someone who said no gets a campaign that quietly
 * routes around people, not the same question again next month.
 */
export function needsPeopleQuestion(source) {
  return source?.mode === "ask" && source?.reason === "never_asked";
}
