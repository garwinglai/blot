/**
 * A creative director's look at the finished ad, before it runs.
 *
 * ⚠️ BROKEN THINGS ONLY (owner call 2026-10-01). It used to judge composition and empty space too,
 * and every taste fix it sent pulled the redraw toward the same safe layout.
 *
 * ⚠️ BROKEN IS WHAT THE BUYER WOULD MISREAD, NOT A LIST (owner call 2026-10-06). It looked for a
 * fixed list of faults and passed anything off it: an agency's terms struck through, which says the
 * agency has none of them, a "vs" ad with one side never drawn, a line set in a pill that looks
 * tappable. It now reads the ad as the person scrolling; the list stays as examples only. Whether a
 * stranger can tell what is sold is asked here too, where it replaced two copy rules (always name the
 * brand, always name the product in the headline) that sent back 41% of all rewrites, mostly falsely.
 *
 * ⚠️ THE ONLY READ OF THE FINAL PICTURE (owner call 2026-09-30). The DOM and pixel checks
 * (htmlToPng, inspectRender) measure what can be measured: text off the frame, a broken image,
 * an empty band. Whether the ad reads on a phone and looks like a designer made it is a
 * judgement, and until now nothing made it: inspectAdImage sees only the raw photograph,
 * before any words are set on it. Its fixes feed the same single rewrite the measured faults do.
 *
 * ⚠️ FAILS OPEN, like inspectAdImage: a review that errors or times out ships the ad as rendered.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const TIMEOUT_MS = 45000;

// Fixes before the verdict, so the verdict follows from what was looked at.
const reviewSchema = z.object({
  fixes: z.array(z.string()).max(3).describe(
    "Up to three things that are broken, each naming what to fix and where. Empty when nothing is broken.",
  ),
  ship: z.boolean().describe("True when nothing on it is broken."),
});

export function reviewBrief({ ad, brand, quotes = null }) {
  return [
    "You are a senior creative director looking at one finished Meta feed ad before it runs. It will be seen on a phone, in a feed, for under two seconds.",
    `Brand: ${brand?.name || "unknown"}.`,
    ad.label ? `The ad argues: ${ad.label}.` : null,
    `It was meant to show: ${ad.design.picture}`,
    ad.hook ? `The words on it should be exactly: "${ad.hook}"` : "It should carry no words of its own beyond what lives inside a depicted screen or conversation.",
    `Outside the picture, Meta itself shows the brand's page name above it${ad.headline ? ` and the headline "${ad.headline}" below it` : ""}. Those are not drawn on the image and are never missing from it.`,
    "Read it as the person scrolling past would, in that glance, and look only for what is broken. Broken means they would misread it, could not read it, or would stop trusting it. Read every part, marks included, the way they would: a line struck through says 'not this', a cross says 'no'. Ask: does every part of it say what the ad argues, or does any of it say something else, even the opposite? Is anything the idea needs missing from the picture? Would a stranger know what is being sold, from the picture, the headline and the page name? Would anything look like a button they could tap? Then the plainer faults: a word too small or too faint to read on a phone, text cut off or set on top of other text or a mark, a misspelling, a logo you cannot make out, a depicted screen too small to read, something that looks unfinished, the same point said twice, or the brand's name set again and again.",
    // A reworded quote is a false statement, so it is broken, not a matter of taste (round 10).
    !Array.isArray(quotes) ? null : quotes.length ? `A customer's real words, the only ones that may appear as a quote: ${quotes.slice(0, 6).map((q) => `"${q}"`).join(" ")} Words set as a customer quote that are not one of these, or a quote credited to a person, are broken.` : "Any words set as a customer quote, or credited to a customer, are broken.",
    "Space, palette, layout and style are the designer's call, and the words were chosen with the owner, so none of those is a fix. When nothing is broken, it ships.",
  ].filter(Boolean).join("\n");
}

/** @returns {Promise<string[]>} fixes for the layout writer, [] when it is ready or the review could not run */
export async function reviewAd({ png, ad, brand, quotes = null, meter = null }) {
  try {
    const call = generateObjectWithFallback("analysis", {
      native: true,
      schema: reviewSchema,
      messages: [{ role: "user", content: [{ type: "text", text: reviewBrief({ ad, brand, quotes }) }, { type: "image", image: png }] }],
      maxOutputTokens: 2000,
      providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "low" } },
      ...(meter ? { meter } : { unmetered: "creative v2 review" }),
    }, "claude-opus");
    const result = await Promise.race([call, new Promise((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))]);
    const object = result?.object;
    if (!object || object.ship) return [];
    return (object.fixes || []).map((f) => String(f).trim()).filter(Boolean).slice(0, 3);
  } catch (err) {
    console.warn("[reviewAd] review failed, shipping the ad as rendered:", err?.message || err);
    return [];
  }
}
