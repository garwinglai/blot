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
 *   2. THE TERMS OF AN OFFER. Blot writes the prompt, so it should fix "by 1 get
 *      1 free" to "BUY 1 GET 1 FREE" — a typo printed on a live ad is worse than
 *      a silent correction. But "buy 3 get 1 free" becoming "buy 1 get 1 free" is
 *      a different offer, and nothing downstream would catch it, because the
 *      model would only ever be checked against its own transcription. So the
 *      numbers are verified deterministically against what the user actually
 *      typed, and a direction that changed them is refused outright.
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
    .enum(["surgical", "layout", "styling"])
    .describe(
      "surgical = a targeted change to what is already there that leaves the layout as it is "
      + "(lighting, colour, removing an object, fixing a word). layout = an existing element is "
      + "made bigger or smaller, moved, or given more or less room around it (a panel, a "
      + "headline, a button, the product). styling = something is being ADDED or RESTYLED and "
      + "needs to be designed (new text, a badge, a button, a restyle of existing text). When "
      + "in doubt, surgical: a needless restyle wrecks an ad someone already liked. A resize "
      + "or a move is never in doubt: it is layout.",
    ),
  text_to_render: z
    .string()
    .max(120)
    .optional()
    .describe(
      "The words that should appear ON the image. Take them from what the user typed and FIX "
      + "OBVIOUS MISSPELLINGS — \"by 1 get 1 free\" is meant to be \"BUY 1 GET 1 FREE\", and a "
      + "typo printed on a live ad is worse than a silent correction. Capitalization is yours to "
      + "choose for the treatment. "
      + "NEVER change the TERMS: every number stays exactly as they wrote it, in the same order "
      + "(buy 3 get 1 free is a different offer from buy 1 get 1 free), and product or brand names "
      + "are never 'corrected'. Omit when they are not adding or changing words.",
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

// A layout edit moves or resizes something, so "same framing" would forbid the very
// change asked for, and the model obeys the lock and hands back the same picture
// (a "make the box smaller" that came back unchanged, 2026-11-19). The lock here
// keeps every element's LOOK and lets the layout move.
const LAYOUT_LOCK =
  "This is a layout change: the size and position of that element must visibly change. "
  + "Keep what everything looks like: the same photo, subject, lighting, colours, and the "
  + "same words, styling, and proportions inside every element. Where moving or shrinking "
  + "something uncovers background, continue the existing photo naturally there.";

const CRAFT =
  "Any text must be large enough to read as a small square in a phone feed, fully inside the "
  + "frame, and set with enough contrast against whatever sits behind it.";

/**
 * Appended by the route whenever a reference image is attached. Deterministic for
 * the same reason PRESERVE is: told only "here are two images", the model
 * collages, and the edit comes back carrying the reference's background, framing,
 * and any text printed on it. `position` is "second" or "third": a brush mark
 * takes the second slot when there is one.
 */
export function referenceNote(position = "second") {
  return `The ${position} image is a REFERENCE the user attached. It is not part of the picture being edited `
    + "and none of it appears in the result on its own. Take from it only what the instruction asks "
    + "for — its style, its product, its colours, or its layout — and nothing else: never its "
    + "background, its framing, its watermark, or any text printed on it. The first image stays the "
    + "picture you are editing.";
}

/**
 * Appended by the route whenever the user brushed an area. The pink is a pointer,
 * not paint: without this the model treats the marked copy as the picture and
 * hands back an ad with a pink smear on it, or edits the whole frame anyway.
 */
export function markNote(where) {
  return "The second image is the same picture with the area to change painted over in a "
    + "translucent pink highlight. Make the change inside that area only"
    + (where ? `, which is ${where}` : "")
    + ". Everything outside it stays exactly as it is in the first image. The pink highlight is "
    + "only a marker: it never appears in the result. Edit the first image.";
}

function mentions(haystack, needle) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return norm(haystack).includes(norm(needle));
}

/** The numbers in a string, in the order they appear. */
function numbersIn(text) {
  return (String(text || "").match(/\d+/g) || []);
}

/**
 * Whether the text we're about to burn onto an ad keeps the user's numbers.
 *
 * Fixing "by" to "BUY" is a kindness. Turning "buy 3 get 1 free" into "buy 1 get
 * 1 free" is a different offer, printed on a live ad, and nothing downstream
 * would catch it — the model would be checked against its own transcription.
 *
 * Subsequence rather than equality on purpose: "add text 50% off and make it 20%
 * brighter" legitimately renders only the 50, so the rendered numbers have to be
 * drawn IN ORDER from what the user wrote, not match it one for one.
 */
export function numbersRespected(userPrompt, rendered) {
  const want = numbersIn(rendered);
  if (want.length === 0) return true;
  const have = numbersIn(userPrompt);
  let i = 0;
  for (const n of have) {
    if (n === want[i]) i += 1;
    if (i === want.length) return true;
  }
  return i === want.length;
}

function buildPrompt({ prompt, brand, hasReference, markedWhere }) {
  const refSlot = markedWhere ? "THIRD" : "SECOND";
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
    markedWhere
      ? "[THEY MARKED AN AREA]\nThe SECOND image is the same picture with the area they painted "
        + `over shown in a translucent pink highlight. It sits in ${markedWhere}. The change happens `
        + "there and nowhere else. Look at what is under the pink and name it in the instruction "
        + "(\"the candle on the left\", \"the empty space under the headline\"), and say where it is, so "
        + "the model cannot pick the wrong thing. When they ask to add something, it goes inside the "
        + "marked area. Never mention pink or a highlight in the instruction: describe the place.\n"
      : null,
    hasReference
      ? `[THEY ALSO ATTACHED A REFERENCE]\nThe ${refSlot} image is a reference they picked, not part `
        + "of the ad. Look at it and name, in the instruction, the one thing they want carried "
        + "over — that exact product, that colour treatment, that layout, that photographic "
        + "style. Be specific about what it is, because the model needs to know which parts of "
        + "the reference matter and which are incidental. Their words decide what to take; if "
        + "they did not say, take the most obvious thing the reference is FOR. Nothing else about "
        + "the reference — its background, its framing, its text — belongs in the result.\n"
      : null,
    "[FIRST, DECIDE THE SCOPE]",
    "Most edits are SURGICAL: fix the lighting, remove that object, make it warmer, fix a "
    + "word. For those, do not art direct. Restate their ask precisely enough "
    + "that the model cannot misread which element they mean, and stop. Adding a treatment nobody "
    + "asked for is how an editor ruins an ad its owner was happy with.",
    "LAYOUT is when an element that is already there is resized, moved, or given more or less "
    + "room around it. Say which element, where it ends up, and how big, so the change is plain "
    + "at a glance on a phone. State sizes and gaps as a share of the frame (\"about 6% of the "
    + "image width on every side\", \"about a third smaller\"), never in pixels: the model cannot "
    + "measure pixels, and a few pixels is a change nobody can see.",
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
    "Never change the product itself. Never restage the scene. Fix a clear typo in their copy, "
    + "but never reword it and never touch the numbers in an offer.",
  ].filter(Boolean).join("\n");
}

/**
 * @param {Object} args
 * @param {string} args.prompt — what the user typed
 * @param {string} args.imageUrl — the image being edited, for vision
 * @param {string|null} [args.markedImageUrl] — the same picture with the
 *   user's brush mark painted on, shown second so it can name what is under it
 * @param {string|null} [args.markedWhere] — that mark's place in words
 *   (describeMarkedArea), the anchor that can't be misread
 * @param {string|null} [args.referenceImageUrl] — a reference the user attached,
 *   shown after the image(s) of the picture so it can name what to carry over
 * @param {Object|null} [args.brand] — brand kit ({ colors, typography })
 * @returns {Promise<{instruction: string, scope: string}|null>}
 */
export async function directCanvasEdit({ prompt, imageUrl, markedImageUrl = null, markedWhere = null, referenceImageUrl = null, brand = null }) {
  const ask = (prompt || "").trim();
  if (!ask || !imageUrl) return null;
  try {
    const call = generateObjectWithFallback("chat", {
      schema: canvasEditSchema,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: buildPrompt({ prompt: ask, brand, hasReference: !!referenceImageUrl, markedWhere: markedImageUrl ? (markedWhere || "the marked area") : null }) },
          { type: "image", image: imageUrl },
          ...(markedImageUrl ? [{ type: "image", image: markedImageUrl }] : []),
          ...(referenceImageUrl ? [{ type: "image", image: referenceImageUrl }] : []),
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

    const words = (object.text_to_render || "").trim();

    // The terms are a commitment, not a draft. A changed number here would ship
    // an offer the owner never agreed to, so refuse the whole direction rather
    // than print it: null falls back to the template, which passes their words
    // through untouched. A correct offer in plain type beats a beautiful wrong one.
    if (words && !numbersRespected(ask, words)) {
      console.warn("[directCanvasEdit] refused — numbers changed:", { ask, words });
      return null;
    }

    // Make sure the text we settled on actually survived into the instruction.
    if (words && !mentions(written, words)) {
      parts.push(`The text must read exactly "${words}".`);
    }
    if (words) parts.push(CRAFT);

    // Deterministic, and only on a surgical edit — a styling edit legitimately
    // changes how part of the image looks, so locking it fights the request.
    if (object.scope === "surgical") parts.push(PRESERVE);
    if (object.scope === "layout") parts.push(LAYOUT_LOCK);

    return { instruction: parts.join(" "), scope: object.scope };
  } catch (err) {
    console.warn("[directCanvasEdit] failed, falling back to template:", err?.message);
    return null;
  }
}
