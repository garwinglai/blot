import { copyWithVariants } from "@/lib/ads/creative/copyVariants";
import { META_LIMITS } from "./metaLimits";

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
    "awareness",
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
 *
 * Accepts the generated object ({ primary_text, headline, description, cta })
 * plus the alternates the writer produced alongside them, and returns the copy
 * with EVERY shippable wording in each array — the approved line first.
 *
 * ⚠️ THE ARRAYS WERE ALWAYS HERE AND ALWAYS HELD ONE STRING. Until 2026-08-19
 * this function wrapped each field in a one-element array, so a shape built to
 * carry Meta's five bodies and five titles carried one of each, all the way down
 * to push. Meta chooses between wordings per impression for the life of the ad,
 * which is far more evidence than Blot's own kill/scale bar ever sees, and we
 * were handing it a single option and calling it a decision.
 *
 * The picture and the angle DO NOT vary — only the words, and every wording
 * argues the same thing. copyVariants.js is where that is enforced; see its
 * header for why this must not become Dynamic Creative.
 *
 * @param {Object} generated
 * @param {Object} [opts]
 * @param {string} [opts.agreedHook] — an opening line the owner signed off, which
 *   every body alternate then has to keep.
 * @param {Object} [opts.ownerStated] — per-field flags for copy the advertiser
 *   wrote themselves, which ships alone rather than being quietly reworded.
 */
export function copyFromGeneratedAd(generated, opts = {}) {
  const { copy } = copyWithVariants({
    generated,
    limits: META_LIMITS,
    agreedHook: opts.agreedHook || null,
    ownerStated: opts.ownerStated || {},
  });
  return copy;
}

const agreedLine = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * The copy that binds onto one cohort box.
 *
 * A box built from an agreed strategy carries `agreed_copy`: the primary text, headline
 * and description the owner agreed replace the generated ones and ship alone, word for
 * word. A box without agreed copy binds what was generated.
 *
 * ⚠️ THE DESCRIPTION USED TO STAY GENERATED, AND THAT WAS THE ODD ONE OUT. Two of an ad's
 * three lines came from the ads step and the third from the copy pass during generation,
 * so one ad was argued by two minds at two different times and the owner approved only
 * two thirds of what shipped. It is agreed with the rest now.
 *
 * @param {Object} generated — a generateSingleAd result
 * @param {Object} box — the cohort box being bound
 * @param {Object} [opts]
 * @param {string} [opts.agreedHook] — the opening line every body alternate keeps
 */
export function copyForBox(generated, box, { agreedHook = null } = {}) {
  const primaryText = agreedLine(box?.agreed_copy?.primary_text);
  const headline = agreedLine(box?.agreed_copy?.headline);
  const description = agreedLine(box?.agreed_copy?.description);
  return copyFromGeneratedAd(
    {
      ...generated,
      ...(primaryText && { primary_text: primaryText }),
      ...(headline && { headline }),
      ...(description && { description }),
    },
    { agreedHook, ownerStated: { primary_text: Boolean(primaryText), headline: Boolean(headline), description: Boolean(description) } },
  );
}

/**
 * Assemble the full creative_context for an envelope entry.
 *
 * @param {Object} args
 * @param {string} args.planId
 * @param {number|null} args.adIndex - explicit target box, or null to auto-pick on bind
 * @param {Object} args.angle - the angle being tested
 * @param {Object} args.generated - generateSingleAd output
 * @param {string} [args.agreedHook] - an opening line the owner signed off
 * @returns {Object} creative_context
 */
export function buildCreativeContext({ planId, adIndex, angle, generated, agreedHook = null }) {
  return {
    plan_id: planId,
    ad_index: Number.isInteger(adIndex) ? adIndex : null,
    angle: slimAngle(angle),
    copy: copyFromGeneratedAd(generated, { agreedHook: agreedHook || angle?.hook || null }),
    cta: typeof generated?.cta === "string" ? generated.cta : null,
  };
}
