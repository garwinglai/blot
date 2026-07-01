/**
 * inspect_landing_page — lets Blot actually OPEN and SEE an ad's landing page in chat (not just
 * cite the URL). Reuses the analyzer's scrape primitive (scrapeLandingPage) so there's one scrape
 * path, and feeds the page's text + a full-page screenshot back to the model via toModelOutput so
 * Blot can read the copy AND see the layout/above-the-fold. The owner's pinned campaign context
 * already prints each ad's "Link URL", so the model passes that URL straight in.
 *
 * execute() returns a SMALL JSON (for the UI / chat runtime); toModelOutput() carries the heavy
 * markdown + screenshot tiles to the model. Tiles never ride the execute return, so the SSE/UI
 * stream stays lean.
 */

import { tool } from "ai";
import { z } from "zod";
import { scrapeLandingPage, isWebUrl } from "@/services/analysis/onDemand/landingPage";

const MODEL_TILE_CAP = 6;

function buildModelText(r) {
  return [
    `Landing page for ${r.ad_name ? `the "${r.ad_name}" ad` : "this ad"} (${r.url}).`,
    `A full-page screenshot is attached in ${r.tiles.length} top-to-bottom section${r.tiles.length === 1 ? "" : "s"} (section 1 = above the fold)${r.tiles_truncated ? "; the page continues beyond the last section" : ""}.`,
    "Audit it as a buyer would: does the page deliver what the ad promised (same offer, claim, price); is the value and a clear call-to-action visible above the fold; does the message match the ad; are trust signals (reviews, guarantees) present where it matters. Name what specifically would lose a visitor and cite the section. A page change is the owner's to make — give them the fix; you can't change the page yourself.",
    r.markdown_truncated ? "(Page text below is truncated to the top of the page; the screenshot covers the rest.)" : "",
    "",
    "PAGE TEXT:",
    r.markdown || "(no text extracted — read the screenshot)",
  ]
    .filter(Boolean)
    .join("\n");
}

// The multimodal model payload: page text + the screenshot tiles as image (`media`) parts.
// Exported so the content shape is unit-tested (the part the model actually reads).
export function buildModelContent(r) {
  const parts = [{ type: "text", text: buildModelText(r) }];
  for (const tile of (r.tiles || []).slice(0, MODEL_TILE_CAP)) {
    parts.push({ type: "media", data: Buffer.from(tile).toString("base64"), mediaType: "image/jpeg" });
  }
  return { type: "content", value: parts };
}

export function createInspectLandingPageTool(context = {}) {
  // Per-request cache keyed by URL: holds the heavy scrape result so toModelOutput can attach the
  // screenshot tiles without them ever passing through the execute return (which the UI sees).
  const cache = new Map();

  return tool({
    description:
      "Open and LOOK AT an ad's landing page. Use it when the owner asks about the destination/landing page, or when a leak is at the landing/cart/checkout stage and you need to see the page to diagnose it. Pass the ad's destination URL (the 'Link URL' shown for that ad in the campaign context). Returns the page's text and a full-page screenshot so you can see the offer, layout, and above-the-fold.",
    inputSchema: z.object({
      url: z.string().describe("The ad's destination/landing page URL — the 'Link URL' from the campaign context."),
      ad_name: z.string().optional().describe("The ad's name, for labeling."),
    }),
    execute: async ({ url, ad_name }) => {
      if (!isWebUrl(url)) {
        cache.set(url, { failed: true, url });
        return { ok: false, url, reason: "That destination isn't a normal web page I can open (a lead form, app, or in-app shop). Tell the owner to check it themselves." };
      }
      try {
        const scraped = await scrapeLandingPage(url);
        if (!scraped) {
          cache.set(url, { failed: true, url });
          return { ok: false, url, reason: "The page returned nothing readable." };
        }
        cache.set(url, { ...scraped, url, ad_name: ad_name || null });
        return { ok: true, inspected_url: url, ad_name: ad_name || null, sections: scraped.tiles.length };
      } catch (err) {
        console.warn("[inspect_landing_page] scrape failed:", String(url).slice(0, 80), err.message);
        cache.set(url, { failed: true, url });
        return { ok: false, url, reason: "I couldn't open that page (it may block automated access). Tell the owner to check it themselves." };
      }
    },
    // What the MODEL sees: the page text + the screenshot tiles. This is the whole point — Blot
    // looks at the page. ai@6 + @ai-sdk/anthropic render `media` parts as image blocks (verified).
    // NB: ai@6 calls this with a WRAPPER { toolCallId, input, output } — the execute return is
    // `.output`, NOT the arg itself. Destructuring it wrong silently drops the screenshot.
    toModelOutput: ({ output }) => {
      const r = cache.get(output?.inspected_url || output?.url);
      if (!r || r.failed) {
        return { type: "content", value: [{ type: "text", text: output?.reason || "Could not open the landing page. Advise the owner to check it manually." }] };
      }
      return buildModelContent(r);
    },
  });
}
