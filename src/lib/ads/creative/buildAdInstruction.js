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
 * One product or several: pass one grounding entry per product image. With more
 * than one, the identity lock pluralizes ("keep each product exactly as shown")
 * and the model is told to feature them together — e.g. "both products in a
 * cabin". The image(s) stay the source of truth for how each product LOOKS.
 *
 * @param {Object} args
 * @param {string} args.prompt — the user's ad/scene request
 * @param {Array<{title?: string|null, description?: string|null}>} [args.products]
 *        one entry per product image (grounding optional per entry); length sets
 *        singular vs plural phrasing
 * @param {string|null} [args.headline] — short in-image text to bake (optional)
 * @param {boolean} [args.styleReference] — when true, a brand STYLE-anchor image
 *        rides LAST in the model's reference set. The instruction tells the model
 *        to match its look/feel (palette, lighting, treatment) but never copy its
 *        contents. The caller guarantees the style image is the final reference.
 * @returns {string}
 */

const MAX_DESCRIPTION_CHARS = 500; // enough to ground, not enough to bloat

export function buildAdInstruction({ prompt, products = [], headline = null, styleReference = false }) {
  const scene = (prompt || "").trim();
  if (!scene) return "";

  const count = Math.max(products.length, 1);
  const parts = [];

  // Identity lock comes first — the product(s) must stay unmistakably themselves.
  if (count > 1) {
    parts.push(
      `Create an advertising image that places the ${count} products shown in the ` +
      "provided images together into a new scene. Keep each product exactly as " +
      "shown — same shape, colors, materials, label, text, and proportions. Do " +
      "not redesign, merge, or leave out any of them.",
    );
  } else {
    parts.push(
      "Create an advertising image that places the product shown in the provided " +
      "image into a new scene. Keep the product exactly as shown — same shape, " +
      "colors, materials, label, text, and proportions. Do not redesign it.",
    );
  }

  // Grounding: what each product IS (helps the model build a fitting scene).
  // The image remains the source of truth for appearance.
  const ground = [];
  for (const p of products) {
    const title = p?.title?.trim();
    const description = p?.description?.trim();
    if (title) {
      ground.push(`Product: ${title}.`);
      if (description) ground.push(description.slice(0, MAX_DESCRIPTION_CHARS));
    } else if (description) {
      ground.push(description.slice(0, MAX_DESCRIPTION_CHARS));
    }
  }
  if (ground.length) parts.push(ground.join(" "));

  // The scene — the ONLY creative direction, straight from the user. No examples.
  parts.push(`Scene: ${scene}. Build only this; do not add unrelated subjects or props.`);

  // Optional STYLE anchor — a real brand image appended LAST in the reference
  // set so the ad inherits the brand's actual aesthetic instead of the model's
  // generic default. Look/feel only; never its contents (it may be a homepage
  // screenshot with UI, or a lifestyle photo of a different subject).
  if (styleReference) {
    parts.push(
      "Style reference: the FINAL image provided is a STYLE reference only — match its " +
      "color palette, lighting, photographic treatment, and overall mood so the ad looks " +
      "on-brand. Do not copy its contents, layout, text, UI, products, or any subject from " +
      "it; take only the look and feel.",
    );
  }

  // Optional short in-image text — quoted verbatim so it renders accurately.
  if (headline && headline.trim()) {
    parts.push(`Add the text "${headline.trim()}" in a clear, legible spot that fits the composition.`);
  }

  return parts.join(" ");
}
