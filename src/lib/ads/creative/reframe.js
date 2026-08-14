/**
 * Aspect-ratio helpers for reshaping an ad image, in TWO strengths.
 *
 * Both keep the picture; they differ on whether the model may move anything.
 *
 *   reframeInstruction   — LOCKED. Same composition, background outpainted around
 *                          it. Used for the placement variants of an APPROVED ad
 *                          ("Use this creative", "Make this size"), which run
 *                          without anyone watching and must come back as
 *                          recognizably the ad that was approved. Permission to
 *                          recompose is also permission to drift: a product
 *                          subtly redrawn, a logo re-lettered.
 *
 *   recomposeInstruction — FREE TO RE-LAY-OUT. Same content, new composition:
 *                          elements rescaled and repositioned for the new frame,
 *                          text moved to where it belongs in the new shape. Used
 *                          by the canvas Reshape tool, where the owner is at the
 *                          wheel, sees the result, and can undo it.
 *
 * The split exists because the locked version is right for automation and wrong
 * for a person: a square ad grown into 9:16 keeps its square composition and
 * arrives as an ad marooned in a tall box, with a band of invented floor under it.
 * That is the correct answer when nobody is looking and the wrong one when
 * somebody asked for a 9:16.
 *
 * Pure + dependency-free (just strings/constants); the Fal call lives in the
 * callers.
 */

// The two ratios we reshape into. The 1:1 is the reused primary, never reframed.
export const VARIANT_ASPECTS = ["4:5", "9:16"];

/**
 * Every ratio the edit model renders natively (fal `aspect_ratio` on
 * nano-banana-pro/edit). Reframing means asking the model for one of THESE and
 * letting it repaint the whole frame at that shape.
 *
 * It matters that the list is finite and enforced. The alternative — padding the
 * image out to an arbitrary target and telling the model to paint the padding —
 * comes back with a hard seam exactly where the padding started, because the
 * model leaves the real pixels untouched and fills around them.
 */
export const MODEL_ASPECTS = ["21:9", "16:9", "3:2", "4:3", "5:4", "1:1", "4:5", "3:4", "2:3", "9:16"];

// Human description per aspect, woven into the reframe instruction.
const ASPECT_DESC = {
  "1:1": "1:1 square format",
  "4:5": "4:5 vertical (portrait) format",
  "9:16": "9:16 full-screen vertical (stories/reels) format",
  "16:9": "16:9 horizontal (landscape) format",
};

/**
 * Snap an arbitrary width/height ratio to the nearest ratio the model can
 * actually render. Returns a MODEL_ASPECTS label, or null for a nonsense input.
 *
 * Distance is measured in log space so it is scale-symmetric: 9:16 and 16:9 sit
 * the same distance from square, which a plain subtraction gets wrong (it treats
 * everything wider than 1 as further away than everything taller).
 *
 * @param {number} ratio — width / height
 * @returns {string|null}
 */
export function nearestModelAspect(ratio) {
  const r = Number(ratio);
  if (!Number.isFinite(r) || r <= 0) return null;
  let best = null;
  let bestDelta = Infinity;
  for (const label of MODEL_ASPECTS) {
    const [w, h] = label.split(":").map(Number);
    const delta = Math.abs(Math.log(r / (w / h)));
    if (delta < bestDelta) {
      bestDelta = delta;
      best = label;
    }
  }
  return best;
}

/**
 * Instruction that reshapes the ALREADY-APPROVED image into a new aspect ratio
 * by outpainting its background — NOT a fresh scene. The subject, products,
 * colors, lighting, and any text must stay identical; only the canvas grows.
 */
export function reframeInstruction(aspect) {
  const desc = ASPECT_DESC[aspect] || `${aspect} format`;
  return (
    `Recompose this exact image into a ${desc}. ` +
    `Keep the subject, product(s), composition, lighting, colors, and any existing text EXACTLY as they appear — ` +
    `do not redraw, replace, move, recolor, or restyle them, and do not add new subjects or props. ` +
    `Naturally extend the existing background (outpaint) to fill the new canvas so nothing important is cropped and the framing feels intentional. ` +
    `The result must look like the SAME photo re-framed for ${aspect}, not a different or newly generated image.`
  );
}

/**
 * Re-lay-out the image for a new ratio: same content, new composition.
 *
 * The difference from reframeInstruction is one thing said two ways — the
 * elements may MOVE and RESIZE. Everything else is pinned harder than in the
 * locked version, because that is what makes the movement safe to grant: the
 * lock moves off the layout and onto identity (what each thing IS), so the model
 * can lay the ad out for the frame without redrawing the product in the process.
 *
 * Written as permissions and goals rather than prohibitions, deliberately. A
 * named prohibition tends to summon the thing it names, and this instruction's
 * failure mode — a band of dead space where the frame grew — is exactly the kind
 * of thing that gets worse when you mention it.
 *
 * @param {string} aspect — a MODEL_ASPECTS label
 * @returns {string}
 */
export function recomposeInstruction(aspect) {
  const desc = ASPECT_DESC[aspect] || `${aspect} format`;
  return (
    `Re-lay out this exact image as a ${desc}. ` +
    `Every element carries over as itself: the same product with the same design, materials, colours and label, ` +
    `the same people, props and surroundings, the same logo reproduced exactly as it appears, and the same words ` +
    `in any text, spelled exactly as they are now. ` +
    `What changes is the layout. Resize and reposition those elements so they sit well in the new frame, put any ` +
    `text where it belongs in the new shape, and continue the existing background — the same place, the same ` +
    `surfaces, the same light — through the space that opens up. ` +
    `Every part of the frame earns its place, the way it would if this had been designed at ${aspect} from the start. ` +
    `Any text stays large enough to read as a small square in a phone feed and sits fully inside the frame. ` +
    `The result is the same photograph and the same ad, recomposed for ${aspect}.`
  );
}
