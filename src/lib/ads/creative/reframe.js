/**
 * Reframe (outpaint) helpers for producing aspect-ratio variants of an ad image.
 *
 * We generate the ad once as a 1:1, then reshape that SAME approved image into
 * 4:5 / 9:16 by outpainting the background — same subject and composition, not a
 * new scene. Shared by the "Use this creative" commit path and the per-placement
 * "Make this size" action so the instruction is identical everywhere.
 *
 * Pure + dependency-free (just strings/constants); the Fal call lives in the
 * callers.
 */

// The two ratios we reshape into. The 1:1 is the reused primary, never reframed.
export const VARIANT_ASPECTS = ["4:5", "9:16"];

// Human description per aspect, woven into the reframe instruction.
const ASPECT_DESC = {
  "4:5": "4:5 vertical (portrait) format",
  "9:16": "9:16 full-screen vertical (stories/reels) format",
};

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
