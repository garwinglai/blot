/**
 * directCanvasEdit — ONE LLM call that turns what someone typed in the canvas
 * into the instruction the image model actually gets.
 *
 * The problem it replaces: the route matched keywords against the prompt and, on
 * a hit, appended a fixed paragraph about the brand. That gave "add text, by 3
 * get 1 free" the right colour and nothing else, so it rendered as bare type
 * floating across the top of an ad whose original headline sat on staggered
 * highlight blocks. A regex cannot tell "add a headline" from "make the headline
 * bigger", and a fixed paragraph cannot know where the negative space is.
 *
 * A model that SEES the image can do both, which is why this is less machinery
 * than the thing it replaces, not more.
 *
 * THE JOB IS MOSTLY TO NOT WRECK THE IMAGE. Canvas is an editor: people come here
 * with a finished ad and a small change in mind. So the call classifies first —
 * surgical or styling — and only reaches for a treatment when something is being
 * ADDED or RESTYLED. "Make brighter" and "remove the vase" come back as the ask
 * itself, and the preserve lock is appended deterministically rather than left to
 * the model's discretion.
 *
 * Two things are never delegated, same contract as the ad art director:
 *   1. THE PRESERVE LOCK on a surgical edit.
 *   2. THE USER'S EXACT WORDS. "by 3 get 1 free" must render as written, typo
 *      included. It is their copy, not a draft to improve.
 *
 * Returns { instruction } or null. Null means the caller falls back to the
 * deterministic builder, so a slow or failed call degrades to today's behavior.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { OVERLAY_TREATMENTS, OVERLAY_PLACEMENTS } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { brandColors, brandFonts } from "@/lib/brand/brandStyle";

const TIMEOUT_MS = 20000;

export const canvasEditSchema = z.object({
  scope: z
    .enum(["surgical", "styling"])
    .describe(
      "surgical = a targeted change to what is already there (lighting, colour, removing or "
      + "moving an object, resizing existing text). styling = something is being ADDED or "
      + "RESTYLED and needs to be designed (new text, a badge, a button, a restyle of existing "
      + "text). When in doubt, surgical: a needless restyle wrecks an ad someone already liked.",
    ),
  text_to_render: z
    .string()
    .max(120)
    .optional()
    .describe(
      "The exact words the user wants ON the image, copied character for character from their "
      + "message including any typo. Omit when they are not adding or changing words.",
    ),
  instruction: z
    .string()
    .min(10)
    .max(1500)
    .describe(
      "The complete instruction for the image model, as one paragraph. For a surgical edit, "
      + "this is essentially their ask made unambiguous. For a styling edit, this describes how "
      + "the new element should look and exactly where it sits.",
    ),
});

// Appended, never delegated. The whole risk of an editor is collateral damage.
const PRESERVE =
  "Change only what this instruction asks for. Everything else in the image stays exactly as it "
  + "is: same subject, same framing, same lighting, same colours, same existing text.";

const CRAFT =
  "Any text must be large enough to read as a small square in a phone feed, fully inside the "
  + "frame, and set with enough contrast against whatever sits behind it.";

function mentions(haystack, needle) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return norm(haystack).includes(norm(needle));
}

function buildPrompt({ prompt, brand }) {
  const colors = brandColors(brand?.colors);
  const fonts = brandFonts(brand?.typography);
  return [
    "You are an art director working inside an image EDITOR. Someone has a finished ad open and "
    + "has typed a change they want. The image is attached. Write the instruction that goes to "
    + "the image model.",
    "",
    "[WHAT THEY TYPED]",
    `"${prompt}"`,
    "",
    "[FIRST, DECIDE THE SCOPE]",
    "Most edits are SURGICAL: fix the lighting, remove that object, make it warmer, make the "
    + "existing headline bigger. For those, do not art direct. Restate their ask precisely enough "
    + "that the model cannot misread which element they mean, and stop. Adding a treatment nobody "
    + "asked for is how an editor ruins an ad its owner was happy with.",
    "Reach for STYLING only when something is being added or restyled and therefore has to be "
    + "designed: new text, a badge, a button, or an explicit request to make existing text look "
    + "better.",
    "",
    "[IF IT IS STYLING — DESIGN IT, DON'T JUST PLACE IT]",
    "Bare type dropped across the middle of a photo is what this is meant to prevent. Look at the "
    + "actual image: find the negative space, see what the light is doing, notice whether there is "
    + "already text you must sit beside rather than fight. Then pick a treatment that fits THIS "
    + "picture:",
    OVERLAY_TREATMENTS.map((t) => `- ${t}`).join("\n"),
    "And place it deliberately:",
    OVERLAY_PLACEMENTS.map((p) => `- ${p}`).join("\n"),
    "Match whatever treatment the ad already uses when it has one. Two different text styles on "
    + "one ad reads as a mistake.",
    colors.length ? `\n[BRAND COLOURS] ${colors.join(", ")}. Use these, not a palette you invent.` : null,
    fonts.length ? `[BRAND TYPE] ${fonts.join(", ")}, or a close match.` : null,
    "",
    "Never change the product itself. Never restage the scene. Never rewrite their words.",
  ].filter(Boolean).join("\n");
}

/**
 * @param {Object} args
 * @param {string} args.prompt — what the user typed
 * @param {string} args.imageUrl — the image being edited, for vision
 * @param {Object|null} [args.brand] — brand kit ({ colors, typography })
 * @returns {Promise<{instruction: string, scope: string}|null>}
 */
export async function directCanvasEdit({ prompt, imageUrl, brand = null }) {
  const ask = (prompt || "").trim();
  if (!ask || !imageUrl) return null;
  try {
    const call = generateObjectWithFallback("chat", {
      schema: canvasEditSchema,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: buildPrompt({ prompt: ask, brand }) },
          { type: "image", image: imageUrl },
        ],
      }],
      temperature: 0.6,
    });
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("canvas_edit_direction_timeout")), TIMEOUT_MS);
    });
    const { object } = await Promise.race([call, timeout]).finally(() => clearTimeout(timer));

    const written = typeof object?.instruction === "string" ? object.instruction.trim() : "";
    if (!written) return null;

    const parts = [written];

    // Their copy, verbatim. A paraphrased promo is a broken ad, not a variation.
    const words = (object.text_to_render || "").trim();
    if (words && !mentions(written, words)) {
      parts.push(`The text must read exactly "${words}", spelled exactly that way.`);
    }
    if (words) parts.push(CRAFT);

    // Deterministic, and only on a surgical edit — a styling edit legitimately
    // changes how part of the image looks, so locking it fights the request.
    if (object.scope === "surgical") parts.push(PRESERVE);

    return { instruction: parts.join(" "), scope: object.scope };
  } catch (err) {
    console.warn("[directCanvasEdit] failed, falling back to template:", err?.message);
    return null;
  }
}
