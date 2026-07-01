/**
 * Pure assembly of the `creative_context` that rides on a creative-phase
 * generated-image envelope entry.
 *
 * The curate gear generates image + copy together for one angle. This helper
 * turns the copy object that generateSingleAd returns (primary_text, headline,
 * description, cta) into the { plan_id, ad_index, angle, copy, cta } context the
 * "Use this creative" button hands to the bind endpoint. Kept pure + side-effect
 * free so it's unit-testable without a model call.
 *
 * The copy sub-shape mirrors cohortDraftShape's copy ({ primary_texts,
 * headlines, descriptions } of { text, length }) so the bind lands cleanly.
 */

/**
 * Slim an angle object down to the fields the cohort box + downstream
 * regeneration actually read. Drops nothing load-bearing (buyer_reason,
 * angle_strategy, etc. are preserved for per-slot regen), but guarantees a
 * plain object even when the model passes extras.
 */
export function slimAngle(angle) {
  if (!angle || typeof angle !== "object") return null;
  const out = {};
  for (const k of [
    "label",
    "framework",
    "awareness_level",
    "angle_strategy",
    "headline_strategy",
    "body_framework",
    "buyer_reason",
  ]) {
    if (angle[k] != null) out[k] = angle[k];
  }
  return out.label || out.framework ? out : null;
}

/**
 * Map a generateSingleAd result into the copy sub-shape.
 * Accepts the generated object ({ primary_text, headline, description, cta }).
 */
export function copyFromGeneratedAd(generated) {
  const g = generated || {};
  const slot = (text) => {
    const t = typeof text === "string" ? text.trim() : "";
    return t ? [{ text: t, length: t.length }] : [];
  };
  return {
    primary_texts: slot(g.primary_text),
    headlines: slot(g.headline),
    descriptions: slot(g.description),
  };
}

/**
 * Assemble the full creative_context for an envelope entry.
 *
 * @param {Object} args
 * @param {string} args.planId
 * @param {number|null} args.adIndex - explicit target box, or null to auto-pick on bind
 * @param {Object} args.angle - the angle being tested
 * @param {Object} args.generated - generateSingleAd output
 * @returns {Object} creative_context
 */
export function buildCreativeContext({ planId, adIndex, angle, generated }) {
  return {
    plan_id: planId,
    ad_index: Number.isInteger(adIndex) ? adIndex : null,
    angle: slimAngle(angle),
    copy: copyFromGeneratedAd(generated),
    cta: typeof generated?.cta === "string" ? generated.cta : null,
  };
}
