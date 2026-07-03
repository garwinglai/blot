/**
 * inspect_website — lets Blot actually OPEN and SEE any URL the owner shares in chat (their
 * homepage, product page, or a landing page they're about to send ads to) and analyze it, not
 * just talk about the link. This is the general-chat sibling of the analyst's inspect_landing_page:
 * same scrape + tiled-screenshot primitive (scrapeLandingPage), same multimodal toModelOutput so
 * Blot reads the copy AND sees the layout — but it isn't tied to a pinned campaign or an ad's
 * "Link URL". The owner pastes a URL and asks Blot to look; Blot passes that URL straight in.
 *
 * execute() returns a SMALL JSON (for the UI / chat runtime); toModelOutput() carries the heavy
 * markdown + screenshot tiles to the model, so the SSE/UI stream stays lean.
 */

import { tool } from "ai";
import { z } from "zod";
import { scrapeLandingPage, isWebUrl, normalizeWebUrl } from "@/services/analysis/onDemand/landingPage";

const MODEL_TILE_CAP = 6;

function buildModelText(r) {
  return [
    `Website page the owner asked you to look at (${r.url})${r.goal ? `. They want your read on it for: ${r.goal}.` : "."}`,
    `A full-page screenshot is attached in ${r.tiles.length} top-to-bottom section${r.tiles.length === 1 ? "" : "s"} (section 1 = above the fold)${r.tiles_truncated ? "; the page continues beyond the last section" : ""}.`,
    "Look at it as an ads strategist judging whether this page will turn paid clicks into customers. Is the core offer and value clear above the fold; is there ONE obvious call-to-action; would the message match an ad you'd send here; are trust signals (reviews, guarantees, real photos) present where they matter; what specifically adds friction or would lose a visitor. Name the concrete fix and cite the section — the owner makes the page change; you can't edit their page yourself.",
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

export function createInspectWebsiteTool() {
  // Per-request cache keyed by URL: holds the heavy scrape result so toModelOutput can attach the
  // screenshot tiles without them ever passing through the execute return (which the UI sees).
  const cache = new Map();

  return tool({
    description:
      "Open and LOOK AT a web page the owner shares — their homepage, a product page, or a landing page. Use it whenever the owner pastes a URL and asks you to analyze, review, audit, or give feedback on their website or a page. Returns the page's text and a full-page screenshot so you can see the offer, layout, copy, and above-the-fold, and judge whether it will convert paid traffic. Pass the URL exactly as the owner gave it.",
    inputSchema: z.object({
      url: z.string().describe("The web page URL the owner shared (their site or a specific page)."),
      goal: z
        .string()
        .optional()
        .describe("What the owner wants your read on, in a few words (e.g. 'ad landing page', 'homepage conversion'). Optional."),
    }),
    execute: async ({ url, goal }) => {
      // Normalize first: a bare domain like "nomohaus.com" (no scheme) is the common way an
      // owner pastes a URL, and isWebUrl would reject it before we ever try to open the page.
      const target = normalizeWebUrl(url);
      if (!isWebUrl(target)) {
        cache.set(target, { failed: true, url: target });
        return { ok: false, url: target, reason: "That isn't a normal web page I can open — send a link to the page you want me to look at." };
      }
      try {
        const scraped = await scrapeLandingPage(target);
        if (!scraped) {
          cache.set(target, { failed: true, url: target });
          return { ok: false, url: target, reason: "The page returned nothing readable." };
        }
        cache.set(target, { ...scraped, url: target, goal: goal || null });
        return { ok: true, inspected_url: target, goal: goal || null, sections: scraped.tiles.length };
      } catch (err) {
        console.warn("[inspect_website] scrape failed:", String(target).slice(0, 80), err.message);
        cache.set(target, { failed: true, url: target });
        return { ok: false, url: target, reason: "I couldn't open that page just now. Double-check the link is right, or paste the page's text and I'll work from that." };
      }
    },
    // What the MODEL sees: the page text + the screenshot tiles. ai@6 + @ai-sdk/anthropic render
    // `media` parts as image blocks. NB: ai@6 calls this with a WRAPPER { toolCallId, input, output }
    // — the execute return is `.output`, NOT the arg itself.
    toModelOutput: ({ output }) => {
      const r = cache.get(output?.inspected_url || output?.url);
      if (!r || r.failed) {
        return { type: "content", value: [{ type: "text", text: output?.reason || "Could not open the page. Ask the owner what's on it." }] };
      }
      return buildModelContent(r);
    },
  });
}
