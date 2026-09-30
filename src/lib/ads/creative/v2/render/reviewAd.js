/**
 * A creative director's look at the finished ad, before it runs.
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
    "Up to three concrete changes a designer would make before running it, each naming what to change and where. Empty when it is ready.",
  ),
  ship: z.boolean().describe("True when a senior designer would run this ad as it is."),
});

export function reviewBrief({ ad, brand }) {
  return [
    "You are a senior creative director looking at one finished Meta feed ad before it runs. It will be seen on a phone, in a feed, for under two seconds.",
    `Brand: ${brand?.name || "unknown"}.`,
    ad.label ? `The ad argues: ${ad.label}.` : null,
    `It was meant to show: ${ad.design.picture}`,
    ad.hook ? `The words on it should be exactly: "${ad.hook}"` : "It should carry no words of its own beyond what lives inside a depicted screen or conversation.",
    "Judge it as the ad a stranger will see. Is every word readable at phone size, with strong contrast? Is there one clear focal point, with the frame composed and nothing crowded, overlapping, cut off or unfinished? Does a depicted screen, card or chart read at a glance, sized to what it holds rather than carrying a large empty area? Is every word spelled right? Is the logo clear?",
    "List only fixes that would change whether it works. Taste you would argue about is not a fix.",
  ].filter(Boolean).join("\n");
}

/** @returns {Promise<string[]>} fixes for the layout writer, [] when it is ready or the review could not run */
export async function reviewAd({ png, ad, brand, meter = null }) {
  try {
    const call = generateObjectWithFallback("analysis", {
      schema: reviewSchema,
      messages: [{ role: "user", content: [{ type: "text", text: reviewBrief({ ad, brand }) }, { type: "image", image: png }] }],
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
