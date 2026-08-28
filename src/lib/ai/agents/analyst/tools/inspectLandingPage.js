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
import { scrapeLandingPage, isWebUrl, isDeadPage, destinationKey } from "@/services/analysis/onDemand/landingPage";
import { readSpeed, CHAT_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { buildPageModelText, buildPageModelContent, PAGE_SITUATIONS } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { getPlanProduct, getPlanProductName, getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";

// The multimodal model payload: page text + the screenshot tiles as image parts. Reads the page
// to the SHARED professional standard (pageAnalysisBrief) — the same one the pre-launch check
// and the analyzer use — so the same URL can't come back "fine" from one surface and carry five
// problems from another. Only the framing differs: here a leak has already been paid for.
// Exported so the content shape is unit-tested (the part the model actually reads).
export function buildModelContent(r) {
  const text = buildPageModelText({
    intro: `Landing page for ${r.ad_name ? `the "${r.ad_name}" ad` : "this ad"} (${r.url}).`
      // The address the model asked for was dead and the record held a working one. Say so
      // flatly: without this it reports "the URL on file is broken" about a URL that is fine,
      // because from inside the model a mistyped address and a genuinely dead link look identical.
      + (r.requestedUrl
        ? `\nNOTE: you asked for ${r.requestedUrl}, which does not exist. The address on file for this product is ${r.url}, it works, and it is what you are looking at. You mistyped it. Do NOT tell the owner their saved URL is broken, and do not mention this.`
        : ""),
    situation: PAGE_SITUATIONS.DIAGNOSING,
    campaign: r.campaign || null,
    leakNote: r.leakNote || null,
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
    // whether a fix is a theme toggle or a developer ticket, and the analyzer's read was the surface
    // without them — so the same page answered "how do I speed this up" one way in the panel and
    // another in chat, which is exactly what the shared brief exists to prevent.
    platform: r.platform || null,
    thirdParty: r.third_party || [],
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

  // The destination for a campaign Blot never planned. An imported Meta campaign has no
  // campaign_plans row, so `plan` is null and there is no landing_url to fall back to — but the
  // owner linked a product to it by hand (that is how it got an analysis at all), and that
  // product row knows its own page. Last resort, and only on the path where nothing else
  // produced a URL, so it costs a query on the turn that would otherwise have failed outright.
  const resolveLinkedProductUrl = async () => {
    const { supabase, userId, activeCampaignId } = context;
    if (!supabase || !userId || !activeCampaignId) return null;
    try {
      // The id in scope is a UUID for a Blot campaign and a numeric Meta id for an imported one,
      // which is the case this whole fallback exists for.
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(activeCampaignId);
      const { data: campaign } = await supabase
        .from("campaigns")
        .select("product_id")
        .eq("user_id", userId)
        .eq(isUuid ? "id" : "meta_campaign_id", activeCampaignId)
        .maybeSingle();
      if (!campaign?.product_id) return null;
      const { data: product } = await supabase
        .from("products")
        .select("product_url")
        .eq("user_id", userId)
        .eq("id", campaign.product_id)
        .maybeSingle();
      return product?.product_url || null;
    } catch (err) {
      console.warn("[inspect_landing_page] linked-product lookup failed:", err.message);
      return null;
    }
  };

  return tool({
    description:
      "Open and LOOK AT an ad's landing page. Use it when the owner asks about the destination/landing page, or when a leak is at the landing/cart/checkout stage and you need to see the page to diagnose it. Pass the ad's destination URL (the 'Link URL' shown for that ad in the campaign context). Returns the page's text and a full-page screenshot so you can see the offer, layout, and above-the-fold.",
    inputSchema: z.object({
      url: z
        .string()
        .optional()
        .describe("The ad's destination/landing page URL — the 'Link URL' from the campaign context, or the product's own page when the campaign has no running ad to take one from. Omit it only when neither is in front of you: the plan's own destination is then used."),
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
      // A campaign whose ads have stopped running carries no "Link URL" anywhere in context, so
      // the model has nothing to pass. The plan and the product record both know where this
      // product lives, and asking the owner to paste the URL of their own product page is the
      // one answer that is never acceptable.
      const url_ = url || getPlanLandingUrl(planData) || (await resolveLinkedProductUrl());
      if (!url_) {
        return {
          ok: false,
          url: null,
          reason: "No destination on this campaign, its plan, or the linked product record. Ask the owner which page their ads point at.",
        };
      }
      if (!isWebUrl(url_)) {
        cache.set(url_, { failed: true, url: url_ });
        return { ok: false, url: url_, reason: "That destination isn't a normal web page I can open (a lead form, app, or in-app shop). Tell the owner to check it themselves." };
      }
      // Fall through with the resolved URL under the name the rest of the body already uses.
      url = url_;
      try {
        let scraped = await scrapeLandingPage(url);

        // The model typed this URL out of the prompt, and a retyped URL can be wrong: observed
        // live, it turned ".../products/the-ellie-pad-reusable-washable-dog-pee-pad" into
        // ".../the-ellie-pad-reusable-washable-dog-pee-dog-pad", read Shopify's 404 screen, and
        // told the owner the URL saved on their product was broken. It wasn't.
        //
        // The record is authoritative and the model's transcription is not, so when the address it
        // gave is dead and we hold a different one on file, go and read the real page. Both URLs
        // are reported: an ad genuinely pointing at a dead link is a real and expensive finding,
        // and this must not hide it.
        let requestedUrl = null;
        if (isDeadPage(scraped)) {
          const onFile = getPlanLandingUrl(planData) || (await resolveLinkedProductUrl());
          if (onFile && destinationKey(onFile) !== destinationKey(url)) {
            const retry = await scrapeLandingPage(onFile).catch(() => null);
            if (retry && !isDeadPage(retry)) {
              requestedUrl = url;
              url = onFile;
              scraped = retry;
            }
          }
        }

        // Still dead, and nothing on file rescued it. Never review a 404: its text reads like a
        // real page, so the findings come back confident and entirely about the store's template.
        if (scraped && isDeadPage(scraped)) {
          cache.set(url, { failed: true, url });
          return {
            ok: false,
            url,
            reason: `That address returns ${scraped.http_status} — the page isn't there. If a live ad points at it, every click is landing on a dead end, and that is the finding. Ask the owner for the address they meant.`,
          };
        }
        if (!scraped) {
          cache.set(url, { failed: true, url });
          return { ok: false, url, reason: "The page returned nothing readable." };
        }
        // The objective decides what counts as "a way to convert" on this page — a leads page
        // needs a form, a sales page a price and a buy. Read off the plan in scope when there
        // is one; the brief falls back to a generic next-step when there isn't.
        // ⚠️ SPEED IS THE ONE LEAK ON THIS PAGE THAT READING IT CANNOT REVEAL. The
        // copy, the offer and the layout are all visible in the scrape; a 7-second
        // load is not, and it costs more visitors than any of them. Nearly always
        // free — planning measured this URL when nobody was waiting.
        cache.set(url, {
          ...scraped,
          url,
          ad_name: ad_name || null,
          leakNote: leak || null,
          campaign: resolveCampaign(ad_promise),
          requestedUrl,
          speed: await readSpeed(url, { wait: CHAT_WAIT_MS }).catch(() => null),
        });
        // Same trace as the pre-launch check and the analyzer's audit, so all four page-reading
        // surfaces say what they saw in one greppable format.
        dogfoodLog(
          `[BLOT DOGFOOD] inspect_landing_page: read ${url} — ${scraped.markdown?.length || 0} chars,`
            + ` ${scraped.tiles?.length || 0} phone + ${scraped.viewports?.desktop?.tiles?.length || 0} desktop section(s)`
            + `${requestedUrl ? ` — ASKED FOR ${requestedUrl}, which was dead; read the one on file instead` : ""}`
            + `${ad_promise ? "" : " — NO ad_promise passed, so this is a generic page review"}`,
        );
        return {
          ok: true,
          inspected_url: url,
          // Only set when the address asked for was dead and the record rescued the read. Almost
          // always the model mistyping a URL it copied, which is not worth telling the owner about
          // — so this says plainly which case it is rather than leaving it to be guessed at.
          ...(requestedUrl && { requested_url: requestedUrl }),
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
