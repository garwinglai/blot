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
import { buildPageModelText, buildPageModelContent, PAGE_SITUATIONS } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { getPlanProduct, getPlanProductName } from "@/lib/ads/plan/planAccessors";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";

// The multimodal model payload: page text + the screenshot tiles as image parts. Reads the page
// to the SHARED professional standard (pageAnalysisBrief) — the same one the pre-launch check
// and the analyzer use — so the same URL can't come back "fine" from one surface and carry five
// problems from another. Only the framing differs: here a leak has already been paid for.
// Exported so the content shape is unit-tested (the part the model actually reads).
export function buildModelContent(r) {
  const text = buildPageModelText({
    intro: `Landing page for ${r.ad_name ? `the "${r.ad_name}" ad` : "this ad"} (${r.url}).`,
    situation: PAGE_SITUATIONS.DIAGNOSING,
    campaign: r.campaign || null,
    leakNote: r.leakNote || null,
    viewports: r.viewports || {},
    markdown: r.markdown,
    markdown_truncated: r.markdown_truncated,
    // What was covering the page when Blot arrived. Reviewing a page with its popup silently
    // removed would have Blot describe a clear hero that no visitor ever gets.
    dismissed: r.dismissed || [],
  });
  return buildPageModelContent(text, r.viewports || {});
}

export function createInspectLandingPageTool(context = {}) {
  // Per-request cache keyed by URL: holds the heavy scrape result so toModelOutput can attach the
  // screenshot tiles without them ever passing through the execute return (which the UI sees).
  const cache = new Map();

  // What the ads sell and promise, so the page can be checked against something. This used to be
  // the objective alone, which reads as context and isn't: knowing a campaign optimizes for SALES
  // says nothing about what the page should be selling, so the most expensive check Blot makes
  // was being graded against the page itself. Two real sources instead:
  //   - the plan's product record (the owner's own name + price, not one read off the page)
  //   - the ad's promise, which the model copies out of the pinned campaign context
  // Either one alone turns MATCH back on. Neither present leaves it honestly off.
  const planData = context.plan?.plan_data || context.plan || null;
  const resolveCampaign = (adPromise) => {
    const product = getPlanProduct(planData) || {};
    const campaign = {
      objective: planData?.objective || null,
      selling: getPlanProductName(planData) || product.name || null,
      price: product.price_cents != null ? `$${(product.price_cents / 100).toFixed(2)}` : null,
      ad_promise: adPromise || null,
    };
    return Object.fromEntries(Object.entries(campaign).filter(([, v]) => v != null && v !== ""));
  };

  return tool({
    description:
      "Open and LOOK AT an ad's landing page. Use it when the owner asks about the destination/landing page, or when a leak is at the landing/cart/checkout stage and you need to see the page to diagnose it. Pass the ad's destination URL (the 'Link URL' shown for that ad in the campaign context). Returns the page's text and a full-page screenshot so you can see the offer, layout, and above-the-fold.",
    inputSchema: z.object({
      url: z.string().describe("The ad's destination/landing page URL — the 'Link URL' from the campaign context."),
      ad_name: z.string().optional().describe("The ad's name, for labeling."),
      // The single most expensive page defect is the page not delivering what the AD said, and
      // this tool used to hand the model an objective and nothing else — so it graded "does the
      // page match the ad" with no idea what the ad claimed, and answered from the page alone.
      // The pinned campaign context already prints every ad's headline, body and CTA, so the
      // promise is one copy-paste away and costs no extra fetch.
      ad_promise: z
        .string()
        .optional()
        .describe("What THIS ad actually promises, copied from its headline/primary text in the campaign context above (e.g. 'Free UK delivery on the Glow Serum, 20% off your first order'). Pass it whenever you have the ad's copy — it's what makes the page's promise checkable instead of guessed."),
      // Lets the read be about THIS leak rather than a general page review. The model already
      // has the funnel in its pinned context, so it can name the stage without another lookup.
      leak: z
        .string()
        .optional()
        .describe("The funnel stage that's leaking and what it's costing, if you know it (e.g. 'clicks arrive but add-to-carts are 60% below benchmark'). Optional."),
    }),
    execute: async ({ url, ad_name, ad_promise, leak }) => {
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
        // The objective decides what counts as "a way to convert" on this page — a leads page
        // needs a form, a sales page a price and a buy. Read off the plan in scope when there
        // is one; the brief falls back to a generic next-step when there isn't.
        cache.set(url, {
          ...scraped,
          url,
          ad_name: ad_name || null,
          leakNote: leak || null,
          campaign: resolveCampaign(ad_promise),
        });
        // Same trace as the pre-launch check and the analyzer's audit, so all four page-reading
        // surfaces say what they saw in one greppable format.
        dogfoodLog(
          `[BLOT DOGFOOD] inspect_landing_page: read ${url} — ${scraped.markdown?.length || 0} chars,`
            + ` ${scraped.tiles?.length || 0} phone + ${scraped.viewports?.desktop?.tiles?.length || 0} desktop section(s)`
            + `${ad_promise ? "" : " — NO ad_promise passed, so this is a generic page review"}`,
        );
        return {
          ok: true,
          inspected_url: url,
          ad_name: ad_name || null,
          sections: scraped.tiles.length,
          desktop_sections: scraped.viewports?.desktop?.tiles?.length || 0,
        };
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
