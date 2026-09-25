/**
 * Read a brand off a website. No user, no database, no billing.
 *
 * This is the ANALYSIS half of what /api/brand-kit/import does, lifted out so a
 * visitor who has not signed up yet can have their brand read. Everything it
 * calls was already pure — smartCrawlBrand takes a URL, analyzeBrandFromContent
 * takes crawl data, analyzeVisualProfile takes a screenshot URL — so nothing had
 * to be loosened to get here. What needed a user was only the PERSISTENCE half
 * (business_profiles, branding, assets, storage), and that is deliberately not
 * in this file.
 *
 * ⚠️ THE SHAPE THIS RETURNS IS A CONTRACT WITH THE CLAIM. onboarding_leads.brand
 * stores it verbatim, and at signup it is replayed into the real tables without
 * re-crawling. Adding a field here is free; renaming one silently drops it from
 * every lead captured before the rename and after the reader was updated.
 *
 * ⚠️ NO USAGE METER, ON PURPOSE. There is no account to debit. recordScrapeUsage
 * and the router both read an ambient meter from AsyncLocalStorage and quietly
 * no-op when there is none, which is exactly right here: the spend is ours, it
 * is marketing, and it is capped by the caller's rate limits rather than by a
 * credit balance. Do NOT "fix" this by opening a meter scope — there is no user
 * id that would make the debit mean anything.
 *
 * ⚠️ THE COMPOSITION STILL MIRRORS api/brand-kit/import/route.js, BUT THE PARTS
 * THAT USED TO BE COPIED NO LONGER ARE. The page shaping (crawlToBrandInput)
 * and the palette rule (mergeBrandColors) are one definition shared by both, so
 * a fix lands on the pre-signup read and the signed-in one at the same time.
 * What is left duplicated is the ORDER the calls are made in. Phase 4 makes
 * that route import this module and keep only its persistence; until then the
 * sequence must be changed in both.
 */

import { smartCrawlBrand } from "@/services/scraping/smartCrawl";
import { analyzeBrandFromContent, analyzeVisualProfile } from "@/lib/ai";
import { classifyIndustry } from "@/lib/ai/agents/brand/classifyIndustry";
import { deriveBrandFeedstock } from "@/services/firecrawl/deriveBrandFeedstock";
import { paletteFromLogoUrl } from "./logoPalette";
import { allMarkdownFrom, scrapedPagesFrom } from "./crawlToBrandInput";
import { mergeBrandColors } from "./mergeBrandColors";

/**
 * @param {string} url                 already normalized and SSRF-checked by the caller
 * @param {Object} opts
 * @param {(step: string, detail: Object) => void} opts.onProgress  fires as each stage lands
 * @returns {Promise<Object|null>} the brand read, or null when the site could not be crawled
 */
export async function analyzeBrandFromUrl(url, { onProgress = () => {} } = {}) {
  onProgress("crawl", { status: "Reading your website" });

  // The visual profile starts the moment the homepage screenshot exists, rather
  // than after the whole crawl — it is a vision call on one image and there is
  // no reason for it to wait behind three more page fetches. Resolved through a
  // promise the callback fills so the await below joins whichever finishes last.
  let resolveVisual;
  const visualPromise = new Promise((resolve) => { resolveVisual = resolve; });

  const crawlStartedAt = Date.now();
  const crawl = await smartCrawlBrand(url, {
    maxAdditionalPages: 3,
    /**
     * ⚠️ NO PRODUCT PAGES, AND IT IS A WHOLE ROUND TRIP SAVED. smartCrawl's
     * fourth step fetches up to three individual product pages, and it does so
     * SERIALLY after the additional pages — a second fetch round against
     * somebody else's website, ten to fifteen seconds, on a screen a stranger is
     * watching before they have an account.
     *
     * It buys nothing here, and that is MEASURED rather than argued. The step
     * exists for JSON-LD prices (see extractProductLinks) and this function
     * never extracts one — but product pages DO land in `additionalPages`, so
     * they reach `scraped_pages` and feed deriveBrandFeedstock, which is the
     * reason someone would want them back. aloyoga.com was crawled both ways
     * before and after this line went in, and replaying the fixed feedstock
     * over each (2026-09-25):
     *
     *     7 pages (3 product) → 7 pain points, 8 use cases, 5 voice examples
     *     4 pages (no product) → 6 pain points, 8 use cases, 5 voice examples,
     *                            and a LONGER positioning note and brand story
     *
     * The collection and shop pages already carry the copy. What was actually
     * starving the feedstock was the truncation inside deriveBrandFeedstock,
     * not the page count; fixing that made this trade free.
     *
     * ⚠️ THE DEFAULT IS UNCHANGED FOR EVERYONE ELSE. This is set here rather than
     * in smartCrawl because the brand-kit import calls that directly, for an
     * owner who is signed in and whose prices DO get read later.
     */
    maxProductPages: 0,
    // Each one becomes a line under "Reading your site to learn the business"
    // while that row is still spinning. See the note in smartCrawl.
    onFact: (fact) => onProgress("crawl", { fact }),
    onHomepageReady: (homepage) => {
      if (!homepage?.screenshot) return resolveVisual({ visual_profile: {}, ad_guidance: {} });
      analyzeVisualProfile(homepage.screenshot)
        .catch((err) => {
          console.error("[analyzeBrandFromUrl] visual profile failed:", err.message);
          return { visual_profile: {}, ad_guidance: {} };
        })
        .then(resolveVisual);
    },
  }).catch((err) => {
    console.error("[analyzeBrandFromUrl] crawl failed:", err.message);
    return null;
  });

  if (!crawl?.homepage) {
    resolveVisual({ visual_profile: {}, ad_guidance: {} });
    return null;
  }

  console.log(`[analyzeBrandFromUrl] timing crawl: ${Date.now() - crawlStartedAt}ms`);

  const pagesCount = crawl.scrapedUrls?.length || 1;
  onProgress("crawl", { status: `Read ${pagesCount} ${pagesCount === 1 ? "page" : "pages"}`, done: true });

  const branding = crawl.homepage.branding || {};
  const logoUrl = branding.logo || branding.images?.logo || branding.images?.favicon || null;

  /**
   * ⚠️ STARTED HERE AND AWAITED AT THE BOTTOM, SO IT COSTS NOTHING. This fetches
   * somebody else's server and decodes an image, and the three model reads below
   * take tens of seconds. Kicking it off now means it has always landed by the
   * time the palette is assembled; awaiting it inline would add its whole
   * round trip to a wait a stranger is already watching a clock on.
   *
   * ⚠️ IT CANNOT REJECT. paletteFromLogoUrl swallows its own failures and returns
   * [], which matters because an unhandled rejection on a floating promise takes
   * the process down rather than the feature.
   */
  const logoColors = paletteFromLogoUrl(logoUrl);

  const allMarkdown = allMarkdownFrom(crawl);

  // Kept verbatim so feedstock can be re-derived, and so ad angles can quote the
  // owner's own page rather than paraphrase it, without paying for a second crawl.
  const scrapedPages = scrapedPagesFrom(crawl, url);

  onProgress("analysis", { status: "Working out what you sell" });

  // Three independent reads of the same text plus the already-running vision
  // call. Feedstock gets null for name and industry because the analysis it
  // would name them from is running beside it — it extracts from the content
  // directly, so those are context rather than inputs.
  /**
   * ⚠️ TIMED INDIVIDUALLY BECAUSE THE TRACK TOTAL CANNOT SAY WHICH OF THESE IS
   * THE LONG POLE. Three calls on three different tiers run here at once —
   * analyzeBrandFromContent on `fast`, the visual profile on `vision`, feedstock
   * on `chat` — and Promise.all reports only the slowest. `deriveBrandFeedstock`
   * is the one under suspicion: it is a Sonnet-class structured call over every
   * page crawled, and leadStore.toPublicBrand strips its two headline outputs
   * (`pain_points`, `use_cases`) before the row reaches a browser, exactly like
   * the page audit's findings were. If these lines say it dominates, it belongs
   * at claim time rather than in front of a waiting stranger.
   *
   * Grep `[analyzeBrandFromUrl] timing`.
   */
  const startedAt = Date.now();
  const timed = (work, label) => work.then((value) => {
    console.log(`[analyzeBrandFromUrl] timing ${label}: ${Date.now() - startedAt}ms`);
    return value;
  });

  const [textAnalysis, visualResult, feedstock] = await Promise.all([
    timed(analyzeBrandFromContent({
      data: [{
        markdown: allMarkdown,
        html: crawl.homepage.html || "",
        metadata: crawl.homepage.metadata || { sourceURL: url },
      }],
    }), "content"),
    timed(visualPromise, "visual"),
    timed(deriveBrandFeedstock({
      brand_name: null,
      industry: null,
      scraped_pages: scrapedPages,
      review_excerpts: [],
    }).catch((err) => {
      console.error("[analyzeBrandFromUrl] feedstock failed:", err.message);
      // `derivation_failed` so the brand kit does not tell the owner their site
      // was missing these. See _emptyResult in deriveBrandFeedstock.
      return { declined: true, derivation_failed: true, decline_reason: err.message, pain_points: [], use_cases: [], brand_story: "", positioning_notes: "", brand_voice_examples: [] };
    }), "feedstock"),
  ]);

  /**
   * ⚠️ NAMED AFTER THE THING, NOT AFTER THE STEP. "Brand profile ready" is what
   * Blot did; these are what Blot FOUND, and only the second kind is worth
   * reading. Seeing their own business name come back is also the cheapest proof
   * available that the crawl landed on the right site.
   *
   * Every line is guarded on the value existing, because a fact nobody found is
   * not a fact — a row reading "0 value props" is worse than no row.
   */
  const found = (key, text, count) =>
    onProgress("analysis", { fact: { key, text, ...(typeof count === "number" ? { count } : {}) } });

  if (textAnalysis.business_name) found("name", textAnalysis.business_name);
  if (textAnalysis.value_props?.length) {
    const n = textAnalysis.value_props.length;
    found("props", n === 1 ? "value prop" : "value props", n);
  }
  if (textAnalysis.target_audience) found("audience", "Audience described");
  if (feedstock?.brand_voice_examples?.length) {
    const n = feedstock.brand_voice_examples.length;
    found("voice", n === 1 ? "voice example" : "voice examples", n);
  }
  onProgress("analysis", { status: "Brand profile ready", done: true });
  onProgress("industry", { status: "Matching you to an industry" });

  // ⚠️ THE MODEL'S FREE-TEXT INDUSTRY IS NOT USABLE AS-IS. This normalizes it to
  // one of Blot's 28 canonical labels, and that label is what declares Meta's
  // special_ad_categories later — credit, employment, housing, politics. A wrong
  // one can get an ad account banned, which is why the visitor confirms it by
  // hand at the gate rather than inheriting it silently. A null here means the
  // classifier was not confident, and the gate then has nothing prefilled, which
  // is the correct outcome: better an empty picker than a confident wrong answer.
  const industryStartedAt = Date.now();
  const industry = await classifyIndustry({
    businessName: textAnalysis.business_name,
    businessDescription: textAnalysis.business_description,
    industryHint: textAnalysis.industry,
    targetAudience: textAnalysis.target_audience,
    contentSample: allMarkdown,
  }).catch((err) => {
    console.error("[analyzeBrandFromUrl] industry failed:", err.message);
    return { label: null, confidence: "low", reasoning: "Classification failed." };
  });

  console.log(`[analyzeBrandFromUrl] timing industry: ${Date.now() - industryStartedAt}ms`);
  onProgress("industry", { status: industry.label || "Industry needs your confirmation", done: true });

  return {
    website_url: url,
    logo_url: logoUrl,
    /**
     * ⚠️ THE SHOT THE VISUAL PROFILE WAS READ FROM, AND IT IS HERE SO THE
     * CONFIRMATION STEP DOES NOT HAVE TO TAKE ONE. readBusinessIdentity used to
     * capture a screenshot purely so claimLead could copy it into the brand kit,
     * which put a full page render on the one screen a stranger sits and watches.
     * This crawl photographs the same homepage regardless. Adding a field here is
     * free — see the contract note at the top of this file.
     */
    homepage_screenshot_url: crawl.homepage.screenshot || null,
    pages_read: pagesCount,
    analysis: {
      ...textAnalysis,
      industry: industry.label,
      industry_classification: {
        source: "ai_firecrawl",
        confidence: industry.confidence,
        reasoning: industry.reasoning,
      },
      colors: mergeBrandColors(await logoColors, branding.colors, textAnalysis.colors),
      detected_fonts: branding.typography?.fontFamilies
        ? Object.values(branding.typography.fontFamilies)
        : [],
    },
    visual_profile: visualResult?.visual_profile || {},
    ad_guidance: visualResult?.ad_guidance || {},
    feedstock,
    scraped_pages: scrapedPages,
    // Raw Firecrawl branding, kept so the claim can re-derive anything the shape
    // above flattened without going back to the network.
    raw_branding: { colors: branding.colors || null, typography: branding.typography || null },
  };
}
