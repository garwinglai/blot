/**
 * artDirectAd — ONE LLM call that writes the image prompt for ONE ad.
 *
 * Replaces the assembled template (identity lock + grounding + a staging
 * technique chosen by `adIndex % 4` + a layout chosen by `adIndex % 5` + text
 * rules, ~194 words of stacked clauses that never once said what good looks
 * like). A model that can SEE the product decides the shot instead.
 *
 * Two things are deliberately NOT delegated, because they are the two that must
 * never drift:
 *
 *   1. THE IDENTITY LOCK — prepended, always. Image-to-image will happily
 *      redraw a striped mat into a different striped mat. This one sentence is
 *      what keeps the real product on screen.
 *   2. THE TEXT STRINGS — verified, and re-appended if the model paraphrased
 *      them. "25% OFF" rendering as "25% Off Sale" is a broken ad, not a
 *      stylistic variation.
 *
 * Everything else — composition, setting, light, palette, framing, where the
 * headline sits — is the model's call.
 *
 * Returns { prompt } or null. A null means the caller falls back to the template
 * path, so a failed or slow call degrades to today's behavior rather than to no
 * ad at all.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { buildArtDirectorPrompt } from "./buildArtDirectorPrompt";

const TIMEOUT_MS = 30000;
const MAX_PRODUCT_IMAGES = 2;

// One field. The art director's job is to write a prompt, not to fill in a form —
// every extra required field is another thing it optimizes for instead of the shot.
export const artDirectionSchema = z.object({
  // Generous on purpose. A tight cap here does not produce a shorter prompt, it
  // fails the WHOLE object and loses the ad — which is exactly what happened when
  // the brief grew to include the brand palette, the register menu and a CTA.
  image_prompt: z
    .string()
    .min(40)
    .max(3000)
    .describe(
      "The complete image-generation prompt for this ad, as ONE paragraph of concrete visual "
      + "description. No headings, no bullets, no preamble.",
    ),
  // The sibling hint. Slicing the first N characters of the prompt was not enough
  // to push ad 2 away from ad 1 — both came back as "dog on the pad on a hardwood
  // floor, banner on top". A named direction is a much sharper thing to steer
  // away from than a truncated paragraph.
  // Optional and generously bounded on purpose: this is a steering hint, and a
  // tight max here failed the WHOLE object (losing the prompt too) when the model
  // wrote 95 characters instead of 90.
  direction_summary: z
    .string()
    .max(240)
    .optional()
    .describe(
      "This shot in one short line, naming the composition, the setting, the text treatment AND "
      + "where that text sits, so the NEXT ad can avoid repeating any of them. E.g. \"overhead "
      + 'flat-lay on pale tile, blunt stat floating low" or "before/after split in a hallway, '
      + 'split labels on each side, no bar".',
    ),
});

// Prepended, never delegated. Identity is what image-to-image gets wrong.
const IDENTITY_LOCK =
  "Keep the product shown in the provided image exactly as it is — same design, colors, "
  + "materials, pattern, and label. Do not redesign it. It can be posed however the shot needs.";

// Appended, never delegated. A quality floor is not a creative decision; it is the
// difference between a photograph and a snapshot, and the template path said nothing
// about it at all.
// A quality FLOOR, not a style. It used to say "clean and deliberate composition",
// which the model read as "be tasteful" and answered with muted interiors-magazine
// shots. What an ad actually needs is contrast and hierarchy so it survives being
// a small square in a crowded feed.
const CRAFT_FLOOR =
  "Photorealistic and professionally lit. Strong tonal contrast and a clear focal hierarchy so "
  + "it reads instantly as a small square in a busy feed. Any text large enough to be legible on "
  + "a phone. Square 1:1 crop. No watermark.";

const VERBATIM =
  "Render every quoted text string exactly as written, correctly spelled, fully legible, "
  + "and inside the frame.";

/** Loose containment check — punctuation and case drift are fine, dropped words are not. */
function mentions(haystack, needle) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return norm(haystack).includes(norm(needle));
}

/**
 * @param {Object} args
 * @param {string[]} [args.productImageUrls] — the seed photo(s), for vision
 * @param {string|null} [args.headline] — on-image text this ad must carry
 * @param {string[]} [args.callouts]
 * @returns {Promise<{prompt: string}|null>}
 */
export async function artDirectAd({
  product = null,
  business = null,
  angle = null,
  offer = null,
  headline = null,
  callouts = [],
  cta = null,
  brand = null,
  siblingDirections = [],
  userScene = null,
  cardScene = null,
  replacingDirection = null,
  assignedRegister = null,
  peerRegisters = [],
  productImageUrls = [],
}) {
  try {
    const brief = buildArtDirectorPrompt({
      product, business, angle, offer, headline, callouts, cta, brand,
      siblingDirections, userScene, cardScene, replacingDirection, assignedRegister,
      peerRegisters,
    });

    const content = [{ type: "text", text: brief }];
    for (const url of (productImageUrls || []).filter(Boolean).slice(0, MAX_PRODUCT_IMAGES)) {
      content.push({ type: "image", image: url });
    }

    const call = generateObjectWithFallback("chat", {
      schema: artDirectionSchema,
      messages: [{ role: "user", content }],
      temperature: 0.9,
    });
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("art_director_timeout")), TIMEOUT_MS),
    );
    const { object } = await Promise.race([call, timeout]);

    const written = typeof object?.image_prompt === "string" ? object.image_prompt.trim() : "";
    // Distinct from the catch below: the call SUCCEEDED and came back empty.
    // Both end in the template, so without saying which, the two are
    // indistinguishable after the fact.
    if (!written) {
      console.warn("[artDirectAd] returned an empty prompt, falling back to template");
      return null;
    }

    const parts = [IDENTITY_LOCK, written];

    // Guard, not a rewrite: only speak up about text the model actually dropped.
    const missing = [];
    if (headline && !mentions(written, headline)) missing.push(`the headline "${headline}"`);
    for (const c of (callouts || []).filter(Boolean).slice(0, 2)) {
      if (!mentions(written, c)) missing.push(`a small callout label reading "${c}"`);
    }
    if (cta && !mentions(written, cta)) missing.push(`a rounded pill button reading "${cta}"`);
    if (missing.length) {
      parts.push(`Include ${missing.join(" and ")}, placed where it fits the composition.`);
    }
    if (headline || cta || (callouts || []).length) parts.push(VERBATIM);

    parts.push(CRAFT_FLOOR);
    return {
      prompt: parts.join(" "),
      summary: (object?.direction_summary || "").trim() || null,
    };
  } catch (err) {
    console.warn("[artDirectAd] failed, falling back to template:", err?.message);
    return null;
  }
}
