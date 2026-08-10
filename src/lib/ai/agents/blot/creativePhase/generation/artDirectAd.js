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
import { resolveBusinessType, CRAFT_BY_TYPE } from "./businessTypeRegisters";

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

// The productless counterpart. With no reference image there is no identity to
// protect, and prepending the lock anyway told the model to preserve "the
// product shown in the provided image" when no image was provided — an
// instruction about nothing, which models resolve by inventing a product and
// then guarding it. The failure is subtle: a concept ad for a SaaS comes back
// centred on a made-up physical box.
//
// So this says the opposite thing explicitly. A concept ad still has to sell,
// which means it still needs a subject; it just isn't an object we own.
const NO_PRODUCT_DIRECTION =
  "There is no product photograph for this ad and no product to depict. Do NOT invent a "
  + "physical product, box, device, or package, and do not show a fake app screen or made-up "
  + "interface. Build the shot from the SITUATION instead: the person, the moment, the place, "
  + "or the before-and-after that the claim is about.";

// Appended, never delegated. A quality floor is not a creative decision; it is the
// difference between a photograph and a snapshot, and the template path said nothing
// about it at all.
// A quality FLOOR, not a style. It used to say "clean and deliberate composition",
// which the model read as "be tasteful" and answered with muted interiors-magazine
// shots. What an ad actually needs is contrast and hierarchy so it survives being
// a small square in a crowded feed.
// The first sentence is BUSINESS-TYPE specific and everything after it is
// universal. "Photorealistic and professionally lit" was hardcoded, which is
// right for physical goods and for a local service — there is something real to
// shoot — and actively wrong for software, where it is the instruction that
// produced a photorealistic stock person at a laptop on every single SaaS ad.
const CRAFT_TAIL =
  "Strong tonal contrast and a clear focal hierarchy so it reads instantly as a small square in "
  + "a busy feed. Any text large enough to be legible on a phone. Square 1:1 crop. No watermark.";

function craftFloorFor(businessType) {
  return `${CRAFT_BY_TYPE[businessType] || CRAFT_BY_TYPE.ecommerce} ${CRAFT_TAIL}`;
}

// "EXACTLY ONCE" is the load-bearing part, and it is here because of a real
// failure: ads came back with the headline printed twice, overlapping and
// offset ("Launch in 60 seconds" stacked on itself, "live in in minutes").
//
// The cause is the guard below. It checks whether the model already worked the
// headline into its prompt using a normalised substring match — so when the
// model writes the words in a slightly different shape, the match misses and the
// guard appends the headline a SECOND time. The prompt now contains the string
// twice, and an image model given a string twice will happily draw it twice.
// Saying "once" makes the duplicate instruction harmless instead of literal.
//
// The one-lockup rule is the other observed failure: a single sentence arrived
// broken across three separate pill blocks stacked down the frame, which reads
// as three unrelated fragments rather than one line.
const VERBATIM =
  "Render every quoted text string exactly as written, correctly spelled, fully legible, "
  + "and inside the frame. Each string appears EXACTLY ONCE — never repeat, echo, duplicate or "
  + "shadow a line anywhere else in the image. A headline is ONE lockup: if it wraps, the lines "
  + "sit together as a single block, never split into separate scattered labels. "
  + "Any other writing in the frame (a notebook, a screen, a label) must be real, legible words "
  + "or left out entirely — never squiggles or gibberish standing in for text.";

// Two rules that are about what CANNOT be in the frame, learned from real output.
//
// THIRD-PARTY MARKS: a generated ad came back with a competitor's logo sitting in
// its chat panel. That is someone else's trademark in paid advertising, a Meta
// policy problem, and an ad that promotes a rival with the owner's budget. The
// replication path already forbade copying a reference's logo; nothing forbade
// inventing one from scratch.
//
// DENSE INTERFACES: telling the model to make a busy dashboard "legible" does not
// work and cannot work — a diffusion model has no way to render a screenful of
// small type, so it produces text-SHAPED nonsense ("Pecouribua non-ombes") that
// looks worse than blur because it invites reading. Real ads solve this by
// throwing the complexity out of focus and keeping ONE element sharp. So the
// instruction is to defocus rather than to try harder.
const FRAME_EXCLUSIONS =
  "Show NO logo, wordmark, icon or brand name belonging to any company other than this "
  + "advertiser — no competitor marks, no third-party app icons, no recognisable platform "
  + "logos anywhere in the frame, including on any screen shown. "
  + "Where a screen is meant to look busy or complicated, render it SOFTLY OUT OF FOCUS, "
  + "angled away, or cropped so individual words are not readable — complexity should read as "
  + "texture. Keep exactly ONE element sharp and readable, with only a few words in it. Never "
  + "fill a screen with small text: it always comes out as nonsense that looks like writing.";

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
    const hasReference = (productImageUrls || []).filter(Boolean).length > 0;
    const brief = buildArtDirectorPrompt({
      product, business, angle, offer, headline, callouts, cta, brand,
      siblingDirections, userScene, cardScene, replacingDirection, assignedRegister,
      peerRegisters,
      hasProductPhoto: hasReference,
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

    // Which opening clause depends on whether there is anything to protect. The
    // lock is only meaningful when a real reference image is going to the model.
    const parts = [hasReference ? IDENTITY_LOCK : NO_PRODUCT_DIRECTION, written];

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

    // Applies to every ad, text or not: a competitor logo can turn up in a
    // wordless frame just as easily.
    parts.push(FRAME_EXCLUSIONS);

    parts.push(craftFloorFor(resolveBusinessType({
      industry: business?.industry,
      hasProductPhoto: hasReference,
    })));
    return {
      prompt: parts.join(" "),
      summary: (object?.direction_summary || "").trim() || null,
    };
  } catch (err) {
    console.warn("[artDirectAd] failed, falling back to template:", err?.message);
    return null;
  }
}
