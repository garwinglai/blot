/**
 * Nano Banana Pro makes the whole ad from the writer's prompt, Opus looks at it once, and one
 * edit fixes what it found (lookPrompt, brief.js). An ad about 80% right is edited, not
 * drawn again, as Google advises for this model. Wrong words are the exception: an edit fixed a pack
 * or a logo but left "the price price you pay" as it was (round 1), so wrong words are drawn again.
 */
import { z } from "zod";
import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { lookPrompt } from "./brief";

const lookSchema = z.object({
  broken: z.array(z.string()).describe("What is broken, each in a few words. Empty when nothing is."),
  fix: z.string().describe("One short edit instruction for the image model, or empty when nothing is broken."),
  in_the_words: z.boolean().describe("True when something broken is in the words or numbers on the image."),
});

// Through the one door to the image model (renderCreative), which meters it to the owner.
function draw({ prompt, imageUrls, aspectRatio, ctx, timeoutMs }) {
  return renderCreative({ intent: "ad", approvedPrompt: prompt, imageUrls, aspectRatio, needsText: true, ctx, ...(timeoutMs && { timeoutMs }) });
}

async function look({ ad, url, research, refs, meter, abortSignal }) {
  const images = [url, ...refs.map((r) => r.url)].map((u) => ({ type: "image", image: new URL(u) }));
  const { object } = await generateObjectWithFallback("analysis", {
    native: true,
    schema: lookSchema,
    messages: [{ role: "user", content: [{ type: "text", text: lookPrompt({ ad, research, refs }) }, ...images] }],
    maxOutputTokens: 4000,
    // Medium, not low: at low it passed a basket full of Snickers and words nobody asked for (2026-10-10).
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "medium" } },
    ...(meter ? { meter } : { unmetered: "simple ad look" }),
    ...(abortSignal && { abortSignal }),
  }, "claude-opus");
  return object;
}

/**
 * ⚠️ A FIX IS LOOKED AT TOO, AND THE BETTER ONE SHIPS (2026-10-10). A redraw for wrong words came
 * back with a Nike swoosh and "SHOP NOW", and shipped unseen. Now the fixed picture gets one look,
 * and the one with less broken goes to the owner, the first when they tie.
 *
 * ⚠️ IT FITS ITS BUDGET (pre-launch audit 2026-10-11). Past Vercel's 300s the picture in flight is
 * lost after its credits were reserved. `budgetMs` bounds it: the first picture and its look fit
 * inside it, and the fix runs only when a whole draw and a look still fit, else the first ships
 * with what the look found, said to the owner.
 * @returns {Promise<{ url, first_url, broken: string[], fix: string, seconds: object }>} broken: what is still wrong on the one shipped
 */
// What a look takes (Opus, medium effort, with images) and the shortest a picture may be given.
const LOOK_MS = 35000;
const MIN_DRAW_MS = 30000;

export async function drawAd({ ad, research, refs, ctx, aspectRatio = "4:5", meter = null, budgetMs = null }) {
  const t0 = Date.now();
  const left = () => (budgetMs ? budgetMs - (Date.now() - t0) : Infinity);
  const refUrls = refs.map((r) => r.url);
  const seeing = (url) => (left() < LOOK_MS ? Promise.resolve({ broken: [], fix: "" })
    : look({ ad, url, research, refs, meter, abortSignal: budgetMs ? AbortSignal.timeout(left()) : undefined }).catch(() => ({ broken: [], fix: "" })));
  const first = await draw({ prompt: ad.image_prompt, imageUrls: refUrls, aspectRatio, ctx, timeoutMs: budgetMs ? Math.max(MIN_DRAW_MS, left() - LOOK_MS) : null });
  if (!first.ok) throw new Error(first.error);
  const t1 = Date.now();
  const seen = await seeing(first.url);
  const t2 = Date.now();
  const again = seen.in_the_words ? { prompt: ad.image_prompt, imageUrls: refUrls } : { prompt: seen.fix, imageUrls: [first.url, ...refUrls] };
  // A fix is drawn only when it and its look fit; an unseen fix never ships (the swoosh, above).
  const fixFits = left() > (t1 - t0) + LOOK_MS;
  const fixed = seen.fix && fixFits ? await draw({ ...again, aspectRatio, ctx, timeoutMs: budgetMs ? Math.max(MIN_DRAW_MS, left() - LOOK_MS) : null }) : null;
  const seenFixed = fixed?.ok && left() >= LOOK_MS ? await seeing(fixed.url) : null;
  const better = seenFixed && seenFixed.broken.length < seen.broken.length;
  const shipped = better ? fixed : first;
  const seconds = { draw: Math.round((t1 - t0) / 1000), look: Math.round((t2 - t1) / 1000), fix: fixed ? Math.round((Date.now() - t2) / 1000) : 0 };
  return {
    url: shipped.url, width: shipped.width || null, height: shipped.height || null, first_url: first.url,
    broken: seen.broken, fix: seen.fix, redrawn: Boolean(seen.fix && seen.in_the_words), kept: better ? "fix" : "first",
    still: (better ? seenFixed : seen).broken, seconds,
  };
}
