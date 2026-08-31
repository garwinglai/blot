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

/**
 * Firecrawl's CSS-extracted colours beat the model's read of them, because one
 * is measured off the stylesheet and the other is a description of a picture.
 * The model only fills gaps.
 *
 * (Same rule as mergeExtractedColors in the import route. One of the pieces
 * Phase 4 collapses into a single definition.)
 */
function mergeColors(firecrawlColors, aiColors) {
  const measured = [firecrawlColors?.primary, firecrawlColors?.secondary, firecrawlColors?.accent].filter(Boolean);
  if (measured.length >= 2) return measured.slice(0, 2);

  const guessed = Array.isArray(aiColors) ? aiColors : [];
  const merged = [...measured];
  for (const color of guessed) {
    if (merged.length >= 2) break;
    if (!color) continue;
    const norm = color.toLowerCase().replace("#", "");
    if (!merged.some((c) => c.toLowerCase().replace("#", "") === norm)) merged.push(color);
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

  const crawl = await smartCrawlBrand(url, {
    maxAdditionalPages: 3,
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

  const pagesCount = crawl.scrapedUrls?.length || 1;
  onProgress("crawl", { status: `Read ${pagesCount} ${pagesCount === 1 ? "page" : "pages"}`, done: true });

  const branding = crawl.homepage.branding || {};
  const logoUrl = branding.logo || branding.images?.logo || branding.images?.favicon || null;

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
  const [textAnalysis, visualResult, feedstock] = await Promise.all([
    analyzeBrandFromContent({
      data: [{
        markdown: allMarkdown,
        html: crawl.homepage.html || "",
        metadata: crawl.homepage.metadata || { sourceURL: url },
      }],
    }),
    visualPromise,
    deriveBrandFeedstock({
      brand_name: null,
      industry: null,
      scraped_pages: scrapedPages,
      review_excerpts: [],
    }).catch((err) => {
      console.error("[analyzeBrandFromUrl] feedstock failed:", err.message);
      return { declined: true, decline_reason: err.message, pain_points: [], use_cases: [], brand_story: "", positioning_notes: "", brand_voice_examples: [] };
    }),
  ]);

  onProgress("analysis", { status: "Brand profile ready", done: true });
  onProgress("industry", { status: "Matching you to an industry" });

  // ⚠️ THE MODEL'S FREE-TEXT INDUSTRY IS NOT USABLE AS-IS. This normalizes it to
  // one of Blot's 28 canonical labels, and that label is what declares Meta's
  // special_ad_categories later — credit, employment, housing, politics. A wrong
  // one can get an ad account banned, which is why the visitor confirms it by
  // hand at the gate rather than inheriting it silently. A null here means the
  // classifier was not confident, and the gate then has nothing prefilled, which
  // is the correct outcome: better an empty picker than a confident wrong answer.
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

  onProgress("industry", { status: industry.label || "Industry needs your confirmation", done: true });

  return {
    website_url: url,
    logo_url: logoUrl,
    pages_read: pagesCount,
    analysis: {
      ...textAnalysis,
      industry: industry.label,
      industry_classification: {
        source: "ai_firecrawl",
        confidence: industry.confidence,
        reasoning: industry.reasoning,
      },
      colors: mergeColors(branding.colors, textAnalysis.colors),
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
