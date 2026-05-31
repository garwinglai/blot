/**
 * Build a faithful ad-generation instruction for nano-banana.
 *
 * Pure function — no IO, fully unit-testable. Produces the prompt that turns a
 * product image into an ad: the product stays locked (image-to-image preserves
 * its real pixels), the model builds the scene the user asked for around it.
 *
 * Two hard rules, both learned the hard way (see the
 * creative_few_shot_category_contamination pitfall + BLOT-IMAGE-STUDIO-BUILD §3):
 *
 *  1. ZERO few-shot / example scenes. Nothing baked in for the model to copy
 *     verbatim — that's what made a whisker-jar get pee-pad copy. The only
 *     scene description comes from the user's own prompt.
 *  2. Ground on the REAL product. Title + description (when available) tell the
 *     model what the thing IS, so it composes a fitting scene — but the IMAGE
 *     is the source of truth for how it LOOKS, and identity is asserted hard.
 *
 * Faithful, not inflated: carry the user's scene request; never invent extra
 * subjects, props, or story.
 *
 * @param {Object} args
 * @param {string} args.prompt — the user's ad/scene request
 * @param {string|null} [args.productTitle]
 * @param {string|null} [args.productDescription]
 * @param {string|null} [args.headline] — short in-image text to bake (optional)
 * @returns {string}
 */

const MAX_DESCRIPTION_CHARS = 500; // enough to ground, not enough to bloat

export function buildAdInstruction({ prompt, productTitle = null, productDescription = null, headline = null }) {
  const scene = (prompt || "").trim();
  if (!scene) return "";

  const parts = [];

  // Identity lock comes first — the product must stay unmistakably itself.
  parts.push(
    "Create an advertising image that places the product shown in the provided " +
    "image into a new scene. Keep the product exactly as shown — same shape, " +
    "colors, materials, label, text, and proportions. Do not redesign it.",
  );

  // Grounding: what the product IS (helps the model build a fitting scene).
  // The image remains the source of truth for appearance.
  const ground = [];
  if (productTitle && productTitle.trim()) ground.push(`Product: ${productTitle.trim()}.`);
  if (productDescription && productDescription.trim()) {
    ground.push(productDescription.trim().slice(0, MAX_DESCRIPTION_CHARS));
  }
  if (ground.length) parts.push(ground.join(" "));

  // The scene — the ONLY creative direction, straight from the user. No examples.
  parts.push(`Scene: ${scene}. Build only this; do not add unrelated subjects or props.`);

  // Optional short in-image text — quoted verbatim so it renders accurately.
  if (headline && headline.trim()) {
    parts.push(`Add the text "${headline.trim()}" in a clear, legible spot that fits the composition.`);
  }

  return parts.join(" ");
}
