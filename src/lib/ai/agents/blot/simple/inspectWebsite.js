/**
 * page with action read — lets Blot actually OPEN and SEE any URL the owner shares in chat (their
 * homepage, product page, or a landing page they're about to send ads to) and analyze it, not
 * just talk about the link. This is the general-chat sibling of the analyst's page with action read_ad_page:
 * same scrape + tiled-screenshot primitive (scrapeLandingPage), same multimodal toModelOutput so
 * Blot reads the copy AND sees the layout — but it isn't tied to a pinned campaign or an ad's
 * "Link URL". The owner pastes a URL and asks Blot to look; Blot passes that URL straight in.
 *
 * execute() returns a SMALL JSON (for the UI / chat runtime); toModelOutput() carries the heavy
 * markdown + screenshot tiles to the model, so the SSE/UI stream stays lean.
 */

import { tool } from "ai";
import { z } from "zod";
import { scrapeLandingPage, isWebUrl, normalizeWebUrl, isDeadPage } from "@/services/analysis/onDemand/landingPage";
import { readSpeed, CHAT_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { buildPageModelText, buildPageModelContent, PAGE_SITUATIONS } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";

// The multimodal model payload: page text + the screenshot tiles as image parts. Reads to the
// SHARED professional standard (pageAnalysisBrief), the same one the pre-launch check and the
// analyzer use, so a page can't come back "fine" from one surface and carry five problems here.
// Exported so the content shape is unit-tested (the part the model actually reads).
export function buildModelContent(r) {
  const text = buildPageModelText({
    intro: `Web page the owner asked you to look at (${r.url})${r.goal ? `. They want your read on it for: ${r.goal}.` : "."}`,
    situation: PAGE_SITUATIONS.OWNER_ASKED,
    campaign: r.campaign || null,
    viewports: r.viewports || {},
    markdown: r.markdown,
    markdown_truncated: r.markdown_truncated,
    // How fast it loads. Free here: the reading is already in the table, measured
    // during planning when nobody was waiting on it. See services/analysis/pageSpeedCache.
    speed: r.speed || null,
    // What was covering the page when Blot arrived. Reviewing a page with its popup silently
    // removed would have Blot describe a clear hero that no visitor ever gets.
    dismissed: r.dismissed || [],
    // ⚠️ ALREADY IN `r` VIA THE SCRAPE SPREAD, AND DROPPED ON THE FLOOR HERE. Both facts decide
    // whether a fix is a theme toggle or a developer ticket, and the tool the owner reaches for most was the surface
    // without them — so the same page answered "how do I speed this up" one way in the panel and
    // another in chat, which is exactly what the shared brief exists to prevent.
    platform: r.platform || null,
    thirdParty: r.third_party || [],
  });
  return buildPageModelContent(text, r.viewports || {});
}

export function createInspectWebsiteTool(ctx = {}) {
  // Per-request cache keyed by URL: holds the heavy scrape result so toModelOutput can attach the
  // screenshot tiles without them ever passing through the execute return (which the UI sees).
  const cache = new Map();

  // The product in focus this conversation, when there is one. Without it this tool was the
  // most thorough page read Blot had AND the least grounded: no product, no price, no
  // objective, so the one check nothing else can do (does the page sell what you're
  // advertising) was the one it couldn't make. Resolved once per tool build, not per call.
  // Read the product from the DATABASE, never from what the model recalls. The whole value of
  // the match check is catching "your record says $34.95, the page says $37.00", and a price the
  // model typed from memory can't catch that — it would just agree with whichever it saw last.
  // Falls back to the product @-mentioned earlier in the conversation.
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const resolveProduct = async (productId) => {
    const objective = ctx.plan?.plan_data?.objective || ctx.plan?.objective || null;
    const id = productId && UUID_RE.test(productId) ? productId : ctx.mentionScope?.activeProductId || null;
    if (!id || !ctx.supabase || !ctx.userId) return objective ? { objective } : null;

    const { data } = await ctx.supabase
      .from("products")
      .select("id, title, price_cents, product_type")
      .eq("id", id)
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (!data) return objective ? { objective } : null;

    return {
      selling: data.title || null,
      what_it_is: data.product_type || null,
      price: data.price_cents != null ? `$${(data.price_cents / 100).toFixed(2)}` : null,
      objective,
    };
  };

  return tool({
    description:
      "Open and LOOK AT a web page the owner shares — their homepage, a product page, or a landing page. Use it whenever the owner pastes a URL and asks you to analyze, review, audit, or give feedback on their website or a page. Returns the page's text and a full-page screenshot so you can see the offer, layout, copy, and above-the-fold, and judge whether it will convert paid traffic. Pass the URL exactly as the owner gave it. "
      + "When the page sells one product, pass product_id, so the read can catch a page priced differently from their own record. "
      + "Your reply is all the owner gets: there is no viewer or marked-up screenshot. If they ask for a full audit and you have no analyzer to open for them, read the page, say a saved report isn't available right now, and tell them what you would change first.",
    inputSchema: z.object({
      url: z.string().describe("The web page URL the owner shared (their site or a specific page)."),
      goal: z
        .string()
        .optional()
        .describe("What the owner wants your read on, in a few words (e.g. 'ad landing page', 'homepage conversion'). Optional."),
      product_id: z
        .string()
        .optional()
        .describe("The UUID of the product this page is selling, when the page is a product page and you know which product it is (from an @-mention or read_business with action products). Blot reads the real price off the record so it can tell you if the page disagrees with it. Omit for a homepage, or when you don't know."),
    }),
    execute: async ({ url, goal, product_id }) => {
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
        // NEVER REVIEW A 404. A dead address still returns a perfectly readable page — a Shopify
        // "Page not found" screen has the store header, a search box and product links — so the
        // read comes back confident and entirely about the store's error template. The other two
        // page-reading surfaces have always guarded this; this one did not, which made the tool
        // the owner reaches for most the one most likely to review a page that isn't there.
        if (isDeadPage(scraped)) {
          cache.set(target, { failed: true, url: target });
          return {
            ok: false,
            url: target,
            reason: `That address returns ${scraped.http_status} — the page isn't there. Double-check the link, and if an ad points at it, every click is landing on a dead end.`,
          };
        }
        // How fast it loads — invisible in the scrape, and the leak that costs the most.
        // Nearly always free: planning measured this URL when nobody was waiting.
        cache.set(target, {
          ...scraped,
          url: target,
          goal: goal || null,
          campaign: await resolveProduct(product_id),
          speed: await readSpeed(target, { wait: CHAT_WAIT_MS }).catch(() => null),
        });
        // The one page-reading surface that left no trace. What Blot SAW is the whole question
        // when a read comes back thin, and "did it get the desktop render" is invisible from the
        // reply — a page read on the phone alone answers differently and looks identical.
        dogfoodLog(
          `[BLOT DOGFOOD] page with action read: read ${target} — ${scraped.markdown?.length || 0} chars,`
            + ` ${scraped.tiles?.length || 0} phone + ${scraped.viewports?.desktop?.tiles?.length || 0} desktop section(s)`
            + `${product_id ? ` — checked against product ${product_id}` : " — no product to price-check against"}`,
        );
        return {
          ok: true,
          inspected_url: target,
          goal: goal || null,
          sections: scraped.tiles.length,
          desktop_sections: scraped.viewports?.desktop?.tiles?.length || 0,
        };
      } catch (err) {
        console.warn("[page with action read] scrape failed:", String(target).slice(0, 80), err.message);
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
