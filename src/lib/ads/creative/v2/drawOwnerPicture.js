/**
 * A picture the owner described, made ready to draw: the words they want on it, and the
 * photograph inside it, both taken from their description and nothing else.
 *
 * ⚠️ THE DESCRIPTION IS A WHOLE AD, NOT A PHOTO (dogfood 2026-10-02). "A split screen, left side
 * says Ai that runs your meta ads, on the right a collage of ad creatives of a product" went to the
 * image model word for word as the photograph, which drew a chat screen with its text cut off,
 * while the concept's own line ("1 photo in. 20 ads out.") was still set over it. Their words
 * stay the layout's brief (ownerPicture), the words they asked for replace the concept's line,
 * and only the part of it that is a photograph goes to the image model.
 *
 * ⚠️ THE WORDS ARE CHECKED IN CODE: words for the image that are not in their description, as
 * they wrote them, are dropped, and the concept keeps its own. Fails open to null, so the ad is
 * still drawn from their words alone (withOwnerPicture without this).
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { normalizeSaid } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { RENDERS } from "./designSchema";

const schema = z.object({
  on_image_words: z.string().nullable().describe("The words they asked to have on the image, in their words, with only their typos, spelling, grammar and capitals fixed. Null when they asked for none."),
  photo: z.string().nullable().describe("What the camera sees, and only that: the real subject (a product, a person, a place, an ad made for a product), its setting and its light. An ad for a product is that product photographed the way an ad shoots it, with no words. A collage, board or grid is one photograph holding the whole set, every shot different. Null only when nothing real is shown."),
  layout: z.string().nullable().describe("Where things go and what is built around the photograph (a split, a chat box, a screen), for the designer. Null when their words already say it."),
  picks: z.string().nullable().describe("What you decided where they left it to you, in one plain sentence (\"The product is a pair of white running sneakers.\"), so every part of the ad shows the same thing. Null when they left nothing to you."),
  render: z.enum(RENDERS).describe("photo: a photograph fills the frame. designed: a layout, which may hold a photograph."),
});

export const drawBrief = (description, concept) => [
  "The owner of this business described the picture they want for one of their Meta ads, in their words:",
  `"${description}"`,
  `The ad argues: ${concept.angle || concept.label || concept.idea || ""}`,
  "Read their description and add nothing they did not ask for. Where they left a choice to you (\"you can pick the product\"), make it, and make it the same in the words and the photograph. Say which words they want on the image, and what in it is real enough to photograph.",
].join("\n\n");

/** Edits between two short words, so a fixed typo still counts as their word. Pure. */
function edits(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/**
 * Their words, typos fixed: every word on the image is one of theirs or a fixed spelling of one
 * ("runs" for "run", "Meta" for "meta"), and most are theirs exactly. Anything else is Blot's
 * line, not theirs, and is dropped. Pure.
 * ⚠️ TYPOS FIXED, WORDS KEPT (dogfood 2026-10-02): "AI that your run your meta ads" was set on the
 * image as typed, because this held them to the letter.
 */
export function theirWords(words, description) {
  const said = normalizeSaid(description).split(" ").filter(Boolean);
  const mine = normalizeSaid(words || "").split(" ").filter(Boolean);
  if (!mine.length) return null;
  const close = (w) => said.some((s) => s === w || (Math.min(s.length, w.length) >= 3 && edits(s, w) <= (w.length > 5 ? 2 : 1)));
  const exact = mine.filter((w) => said.includes(w)).length;
  return mine.every(close) && exact * 2 >= mine.length ? String(words).trim() : null;
}

/**
 * ⚠️ THE PICK REACHES THE WHOLE AD (dogfood 2026-10-02): "you can choose the product" was chosen
 * as sneakers in the photo only, so the layout chose coffee for the chat and the headline. The
 * layout gets their words plus the pick. `layout` is asked for so placement has somewhere to go
 * besides the photo (it had drawn a tablet with a chat screen into the photograph); it is not used.
 * @returns {Promise<{ hook: string|null, photo: string|null, picks: string|null, render: string }|null>}
 */
export async function drawOwnerPicture(concept, description, { meter = null } = {}) {
  try {
    const { object } = await generateObjectWithFallback("analysis", {
      native: true,
      schema, prompt: drawBrief(description, concept), maxOutputTokens: 4000,
      providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "medium" } },
      ...(meter ? { meter } : { unmetered: "owner picture read" }),
    }, "claude-opus");
    return { hook: theirWords(object.on_image_words, description), photo: object.photo || null, picks: object.picks || null, render: object.render };
  } catch (err) {
    console.warn("[drawOwnerPicture] read failed, drawing from their words alone:", err?.message || err);
    return null;
  }
}
