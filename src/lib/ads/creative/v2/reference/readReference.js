/**
 * An ad the owner gave to build from, read into plain facts the writer can follow: its layout, its
 * look, how its photograph is shot, what it shows and the words on it (migration item 4).
 *
 * The image model sees the image itself (renderV2Creative adImages); the writer reads these facts, so the idea
 * it writes already fits the reference's structure. Fails open to null: the ad is still written
 * and drawn, with the drawing step following the image alone.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const TIMEOUT_MS = 45000;

const readSchema = z.object({
  kind: z.string().describe("What kind of ad it is, in a few words (a product hero, a before and after, a review card, a chat screenshot, a comparison)."),
  layout: z.string().describe("Where everything sits, top to bottom: each block of words and its size and weight against the rest, the photograph or graphic and how much of the frame it takes, the logo, any badge, button or frame."),
  look: z.string().describe("Its look and feel: the ground, the palette, the feel of the type (a serif, a heavy sans, handwritten), the mood."),
  photo: z.string().nullable().describe("How its photograph is shot: the subject, angle, distance, light and setting. Null when it has none."),
  shows: z.string().describe("What is in the picture, item by item."),
  words: z.array(z.string()).describe("Every line of words on it, exactly as written."),
});

export const READ_BRIEF = "This is a Meta feed ad a business owner wants their own ad built from. Describe it so a designer could rebuild its structure and look for a different business without seeing it: what kind of ad it is, the layout, the look and feel, how the photograph is shot, what it shows, and every line of words on it exactly. Say sizes and positions in words (the top half, most of the frame), never in numbers or percentages.";

/** @returns {Promise<{ kind, layout, look, photo, shows, words: string[] }|null>} */
export async function readReference(url, { meter = null } = {}) {
  if (!url) return null;
  try {
    const call = generateObjectWithFallback("analysis", {
      native: true,
      schema: readSchema,
      messages: [{ role: "user", content: [{ type: "text", text: READ_BRIEF }, { type: "image", image: new URL(url) }] }],
      maxOutputTokens: 3000,
      providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "low" } },
      ...(meter ? { meter } : { unmetered: "reference read" }),
    }, "claude-sonnet");
    const result = await Promise.race([call, new Promise((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))]);
    return result?.object || null;
  } catch (err) {
    console.warn("[readReference] read failed, the drawing step follows the image alone:", err?.message || err);
    return null;
  }
}
