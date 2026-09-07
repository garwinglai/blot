/**
 * One page, four seconds: who is this business and what do they sell.
 *
 * ⚠️ THIS IS THE CHEAP READ, AND IT EXISTS SO THE EXPENSIVE ONE IS NOT THE ONLY
 * OPTION. analyzeBrandFromUrl is up to nine page fetches and four model calls —
 * correct when we are building somebody's brand kit, ruinous on a public tool
 * anyone can hit. One page is enough to know what a business sells, which is all
 * an ad critique or a page audit needs from it.
 *
 * ⚠️ IT WAS BORN INLINE IN /api/onboarding/identify AND NOW HAS THREE CALLERS.
 * The pre-signup confirmation step and all three free tools ask the identical
 * question, and the answer feeds a model in every case. A second copy would mean
 * the same URL describing a business one way to the onboarding flow and another
 * way to the tool that judges their ad against it.
 *
 * ⚠️ WHY THE FREE TOOLS PASS THIS TO EVERY ANALYSIS. auditLandingPage takes a
 * `business` and grades very differently without one — live on blot.dev, an audit
 * that did not know whose site it was read a free-trial signup page as a checkout
 * and told the owner to put $59/month on the first screen. Right for a checkout,
 * wrong for a trial, and unknowable from a URL alone.
 *
 * ⚠️ A 404 IS NOT A BUSINESS. Shopify's missing-product page has a header, a
 * search box and product links, so it scrapes into perfectly readable markdown —
 * which is exactly how inspect_website once wrote confident findings about a
 * store's error template.
 */

import { scrapePage } from "@/services/scraping/firecrawl";
import { generateTextWithFallback } from "@/lib/ai/core/router";
import { hostOf } from "@/lib/utils/webUrl";

/**
 * A sentence in the owner's terms, not their homepage's.
 *
 * Meta descriptions are written for search engines and read like it ("Shop the
 * best X online | Free shipping"), so they are the fallback rather than the
 * answer.
 *
 * ⚠️ gemini-3.1-flash-lite BY NAME, NOT THE HEAD OF THE `fast` CHAIN, AND THE
 * SMALL maxOutputTokens IS WHY. That chain leads with o4-mini, which REASONS: it
 * spends the whole output budget thinking and returns an EMPTY string. Measured
 * live against blot.dev — 64/64 output tokens as reasoning at a 120 cap, 576/576
 * at a 600 cap, `finishReason: "length"` and no text both times. Raising the cap
 * does not fix it, it only costs more.
 *
 * The symptom is silent and looks like success: `text` comes back empty, the
 * guard below falls through to `description`, and every caller gets the SEO
 * boilerplate this function exists to avoid — after paying four seconds for it.
 * Caught on /api/onboarding/identify before this file was extracted; the
 * extraction copied the pre-fix version, so it is written down here now.
 */
async function describeBusiness({ markdown, description, host }) {
  const source = (markdown || "").slice(0, 3000).trim();
  if (!source) return description || null;

  try {
    const { text } = await generateTextWithFallback("fast", {
      // No account to bill — the spend is ours, capped by the caller's limits.
      // Declared so the router does not warn about an unmetered call.
      unmetered: true,
      maxOutputTokens: 120,
      prompt: `Here is the top of the homepage of ${host}.

${source}

In ONE sentence under 130 characters, say what this business sells and who for. Write it the way the owner would say it out loud to a stranger, not the way their homepage says it. No marketing adjectives, no em dashes, no semicolons. If you genuinely cannot tell what they sell, reply with exactly: UNCLEAR`,
    }, "gemini-3.1-flash-lite");

    const line = (text || "").trim().replace(/^["']|["']$/g, "");
    if (!line || line === "UNCLEAR" || line.length > 200) return description || null;
    return line;
  } catch (err) {
    console.error("[readBusinessIdentity] description failed:", err.message);
    return description || null;
  }
}

/**
 * @param {string} url  already normalized and SSRF-checked by the caller
 * @returns {Promise<{ok: true, identity: object} | {ok: false, dead?: boolean, reason: string}>}
 */
export async function readBusinessIdentity(url) {
  if (!url) return { ok: false, reason: "No address to read." };

  let scraped;
  try {
    /**
     * ⚠️ TEXT AND BRANDING ONLY, AND THE THREE FORMATS THAT ARE MISSING WERE THE
     * COST OF THIS STEP. This used to call scrapeWithScreenshot, which asks for
     * `screenshot`, `images` and `html` as well — a full render, a photograph and
     * an image-detection sweep — and then this function read NONE of them. The
     * visitor was watching a rendered screenshot being taken of a page so that a
     * model could read the first 3000 characters of its markdown.
     *
     * ⚠️ THE SCREENSHOT HAD ONE DOWNSTREAM READER AND IT NOW GETS A BETTER ONE.
     * claimLead copied `identity.screenshot_url` into the brand kit's
     * `homepage_screenshot_url`. analyzeBrandFromUrl already captures the same
     * homepage — that is the shot the visual profile is derived from — so it
     * returns it now and the claim prefers it. Nothing lost, one render saved on
     * the only screen in this flow where somebody is sitting and waiting.
     */
    scraped = await scrapePage(url, { screenshot: false, images: false, html: false });
  } catch (err) {
    console.error("[readBusinessIdentity] scrape failed:", err.message);
    return { ok: false, reason: "I couldn't open that address. Check it and try again." };
  }

  const status = scraped?.metadata?.statusCode;
  if (typeof status === "number" && status >= 400) {
    return { ok: false, dead: true, reason: "That address loads an error page. Check it and try again." };
  }

  const host = hostOf(url);
  const branding = scraped?.branding || {};
  const metadata = scraped?.metadata || {};

  const oneLiner = await describeBusiness({
    markdown: scraped?.markdown,
    description: metadata.description,
    host,
  });

  return {
    ok: true,
    identity: {
      // Firecrawl's branding read first, then the page title, then the host. The
      // host is always something rather than nothing, and someone confirming
      // "acme.com" against their own logo still knows whether it is theirs.
      name: branding.name || branding.siteName || metadata.ogSiteName || metadata.title || host,
      one_liner: oneLiner,
      logo_url: branding.logo || branding.images?.logo || null,
      favicon: branding.images?.favicon || metadata.favicon || null,
      /**
       * ⚠️ ALWAYS NULL NOW, AND THE KEY STAYS SO OLD ROWS STILL READ. Leads
       * captured before the scrape was trimmed carry a real URL here and
       * claimLead still falls back to it. Nothing writes one any more: taking a
       * photograph of the homepage cost this step most of its wall clock and the
       * only reader is a step that happens minutes later, by which time
       * analyzeBrandFromUrl has captured the same page anyway.
       */
      screenshot_url: null,
      source_url: url,
    },
  };
}

/**
 * The identity as a prompt block.
 *
 * ⚠️ NAMED AS THE OWNER'S OWN WORDS, NOT AS FACT. The one-liner is a model's
 * summary of a homepage, so a prompt that states it flatly invites a second model
 * to build findings on top of a guess. Labelling the source is what lets the
 * analysis disagree with it when the page says otherwise.
 */
export function identityPromptBlock(identity) {
  if (!identity) return "";
  const lines = ["## THE BUSINESS (read from their website, one page)"];
  if (identity.name) lines.push(`Name: ${identity.name}`);
  if (identity.one_liner) lines.push(`What they sell, summarized from their homepage: ${identity.one_liner}`);
  if (identity.source_url) lines.push(`Website: ${identity.source_url}`);
  lines.push(
    "This is a one-page read of their homepage, not a verified profile. If what you are looking at contradicts it, trust what you are looking at and say so.",
  );
  return lines.join("\n");
}
