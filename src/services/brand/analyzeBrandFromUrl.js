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
 * ⚠️ DUPLICATION, KNOWINGLY, FOR NOW. The composition below mirrors the middle
 * of api/brand-kit/import/route.js. Phase 4 of the onboarding-first plan makes
 * that route import this module and keeps only its persistence; until then the
 * two must be changed together. See docs/ONBOARDING-FIRST-PLAN.md §6.6.
 */

import { smartCrawlBrand } from "@/services/scraping/smartCrawl";
import { analyzeBrandFromContent, analyzeVisualProfile } from "@/lib/ai";
import { classifyIndustry } from "@/lib/ai/agents/brand/classifyIndustry";
import { deriveBrandFeedstock } from "@/services/firecrawl/deriveBrandFeedstock";
import { paletteFromLogoUrl } from "./logoPalette";

/**
 * Three readings of the same palette, in order of how much they can be trusted.
 *
 * ⚠️ THE LOGO OUTRANKS THE STYLESHEET, AND THAT IS A CORRECTION. Firecrawl's
 * CSS-extracted colours used to win outright on the reasoning that measured
 * beats guessed. They are measured — just not measured off anything the owner
 * chose. The most-declared colour on a Shopify or Squarespace site is a theme
 * default, a link blue or the near-black of body text, and it came back wrong
 * for a lot of accounts (owner's call 2026-09-10). The logo is the one asset on
 * the site whose colours are definitely deliberate, and paletteFromLogoUrl
 * counts its actual pixels.
 *
 * ⚠️ THE STYLESHEET IS STILL SECOND, NOT DELETED. Plenty of logos are a
 * monochrome wordmark and hold no colour at all; paletteFromLogoUrl returns []
 * for those rather than inventing one, and this falls straight through to the
 * behaviour it had before. The model stays last, filling gaps only.
 *
 * (The import route's mergeExtractedColors is the same rule. One of the pieces
 * Phase 4 collapses into a single definition — change them together.)
 */
/** Case and hash insensitive, so "#C8102E" and "c8102e" are one colour. */
const normHex = (c) => String(c).toLowerCase().replace("#", "");

function mergeColors(logoColors, firecrawlColors, aiColors) {
  /**
   * ⚠️ THE MEASURED COLOURS ARE DEDUPED NOW, AND THEY WERE THE ONE LIST THAT WAS
   * NOT. The loop below has always skipped a repeat of a colour it already
   * holds; this line took Firecrawl's primary, secondary and accent on trust —
   * and a brand whose primary IS its secondary (lululemon, #C8102E for both)
   * produced a two-colour palette of the same colour twice.
   *
   * It crashed rather than looking silly: LeadBrandMarks keys its swatches by
   * hex, so React got two children with the key `#C8102E` and threw. The panel
   * dedupes defensively too, because rows written before this fix still carry
   * the pair.
   */
  const measured = [];
  for (const c of [
    ...(Array.isArray(logoColors) ? logoColors : []),
    firecrawlColors?.primary,
    firecrawlColors?.secondary,
    firecrawlColors?.accent,
  ]) {
    if (c && !measured.some((m) => normHex(m) === normHex(c))) measured.push(c);
  }
  if (measured.length >= 2) return measured.slice(0, 2);

  const guessed = Array.isArray(aiColors) ? aiColors : [];
  const merged = [...measured];
  for (const color of guessed) {
    if (merged.length >= 2) break;
    if (!color) continue;
    if (!merged.some((c) => normHex(c) === normHex(color))) merged.push(color);
  }
  return merged.length ? merged : guessed.slice(0, 2);
}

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
     * It buys nothing here. That step exists for JSON-LD prices (see
     * extractProductLinks) and this function never extracts a price: it folds the
     * markdown into the same pile as everything else, so the only thing three
     * product pages add to a brand read is three more product pages of text the
     * homepage and the shop page already covered.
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

  const allMarkdown = [
    crawl.homepage.markdown || "",
    ...(crawl.additionalPages || []).map((p) => p.markdown || ""),
  ].join("\n\n---\n\n");

  // Kept verbatim so feedstock can be re-derived, and so ad angles can quote the
  // owner's own page rather than paraphrase it, without paying for a second crawl.
  const fetchedAt = new Date().toISOString();
  const scrapedPages = [
    crawl.homepage.markdown
      ? { url: crawl.homepage.metadata?.sourceURL || url, markdown: crawl.homepage.markdown, fetched_at: fetchedAt }
      : null,
    ...(crawl.additionalPages || []).map((p) =>
      p.markdown ? { url: p.url || p.metadata?.sourceURL || null, markdown: p.markdown, fetched_at: fetchedAt } : null,
    ),
  ].filter(Boolean);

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
      return { declined: true, decline_reason: err.message, pain_points: [], use_cases: [], brand_story: "", positioning_notes: "", brand_voice_examples: [] };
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
      colors: mergeColors(await logoColors, branding.colors, textAnalysis.colors),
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
