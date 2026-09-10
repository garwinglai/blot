import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { smartCrawlBrand } from "@/services/scraping/smartCrawl";
import { analyzeBrandFromContent, analyzeVisualProfile, classifyImages, filterImagesBySize } from "@/lib/ai";
import { meterForLLM } from "@/lib/billing/credits";
import { spendGate, hasCompletedOnboarding } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { classifyIndustry } from "@/lib/ai/agents/brand/classifyIndustry";
import { deriveBrandFeedstock } from "@/services/firecrawl/deriveBrandFeedstock";
// Price matching deferred — runs after user selects images to import
import { fetchAndSaveLogo, persistBrandKit } from "@/services/brand/persistBrandKit";
import { paletteFromLogoUrl } from "@/services/brand/logoPalette";
import { saveImageToAssets } from "@/services/assets";

/**
 * Map AI-generated categories to our simplified category system
 * AI returns: product, hero, lifestyle, screenshot, decorative, stock, logo
 * We use: logo, product, lifestyle, general
 */
function mapToStandardCategory(aiCategory) {
  switch (aiCategory) {
    case "product":
      return "product";
    case "hero":
      return "lifestyle"; // Hero images are lifestyle shots
    case "lifestyle":
      return "lifestyle"; // Lifestyle shots stay lifestyle
    /**
     * ⚠️ KEPT AS ITSELF, WAS FLATTENED TO "product". Flattening was right when
     * nothing downstream read "screenshot" — but productAssets.js now counts it as a
     * product picture everywhere the old string was checked, so the honest value
     * behaves identically and is finally worth storing. It is also the only way a
     * software business's assets are distinguishable from a shampoo bottle's.
     */
    case "screenshot":
      return "screenshot";
    case "decorative":
    case "stock":
    case "logo":
    default:
      return "general"; // Everything else defaults to general
  }
}

/**
 * Merge the logo's own colours with Firecrawl's CSS extraction and the model's
 * read, in that order.
 *
 * ⚠️ THE LOGO GOES FIRST — see the long note on mergeColors in
 * analyzeBrandFromUrl.js, which this mirrors. CSS extraction is measured but it
 * measures the theme, not the brand, and it was coming back wrong. A monochrome
 * logo yields [] and this falls through to exactly what it did before.
 */
function mergeExtractedColors(logoColors, firecrawlColors, aiColors) {
  // ⚠️ DEDUPED, because a logo colour and the CSS primary are frequently the
  // same colour and LeadBrandMarks keys its swatches by hex — two identical
  // keys is a React crash, not a cosmetic repeat.
  const fcColors = [];
  for (const c of [
    ...(Array.isArray(logoColors) ? logoColors : []),
    firecrawlColors?.primary,
    firecrawlColors?.secondary,
    firecrawlColors?.accent,
  ]) {
    if (!c) continue;
    const norm = String(c).toLowerCase().replace("#", "");
    if (!fcColors.some((m) => String(m).toLowerCase().replace("#", "") === norm)) fcColors.push(c);
  }

  if (fcColors.length >= 2) return fcColors.slice(0, 2);

  const aiList = Array.isArray(aiColors) ? aiColors : [];
  const merged = [...fcColors];

  for (const color of aiList) {
    if (merged.length >= 2) break;
    if (!color) continue;
    const norm = color.toLowerCase().replace("#", "");
    const isDupe = merged.some((c) => c.toLowerCase().replace("#", "") === norm);
    if (!isDupe) merged.push(color);
  }

  return merged.length > 0 ? merged : aiList.slice(0, 2);
}

/**
 * Extract product name from Shopify/ecommerce URL
 * @param {string} url - Image URL
 * @returns {string|null} CamelCase product name or null
 */
function extractProductNameFromUrl(url) {
  try {
    const urlParts = url.split('/').pop().split('?')[0];
    const nameWithoutExt = urlParts.replace(/\.[^.]+$/, '');

    const words = nameWithoutExt
      .split(/[-_]/)
      .filter(w => {
        if (/^\d+$/.test(w)) return false;
        if (w.length <= 1) return false;
        const lowerW = w.toLowerCase();
        if (['the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'from', 'with'].includes(lowerW)) return false;
        return true;
      });

    const relevantWords = words.slice(0, 2);
    if (relevantWords.length === 0) return null;

    return relevantWords
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join('');
  } catch {
    return null;
  }
}

/**
 * Extract descriptive name from Claude Vision description
 * @param {string} description - Image description from Claude
 * @returns {string|null} CamelCase descriptive name or null
 */
function extractNameFromDescription(description) {
  if (!description) return null;

  try {
    const words = description
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .split(/\s+/)
      .filter(w => {
        const stopWords = ['with', 'the', 'a', 'an', 'and', 'or', 'in', 'on', 'at', 'to', 'of', 'showing', 'placed', 'featuring', 'has'];
        return !stopWords.includes(w) && w.length > 2;
      });

    const relevantWords = words.slice(0, 3);
    if (relevantWords.length === 0) return null;

    return relevantWords
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join('');
  } catch {
    return null;
  }
}

/**
 * Detect junk/low-quality extracted names that should be rejected
 * @param {string} name - Extracted name to validate
 * @returns {boolean} True if name is junk and should be rejected
 */
function isJunkName(name) {
  if (!name || name.length < 3) return true;

  const lowerName = name.toLowerCase();

  // Camera file patterns (DSCF, IMG, DSC, etc.)
  const cameraPatterns = [
    /^dscf\d/i,      // DSCF1234
    /^img[_\d]/i,    // IMG_1234, IMG1234
    /^dsc\d/i,       // DSC1234
    /^p\d{4}/i,      // P1000, P2000
    /^dji[_\d]/i,    // DJI drone files
    /^gopr\d/i,      // GoPro files
    /^_dsc/i,        // _DSC1234
  ];

  // Page context words (from URLs)
  const pageWords = [
    'about', 'contact', 'home', 'index', 'page',
    'products', 'shop', 'services', 'team', 'blog',
    'hero', 'banner', 'header', 'footer', 'main'
  ];

  // Generic/meaningless words
  const genericWords = [
    'image', 'img', 'photo', 'pic', 'picture',
    'file', 'asset', 'temp', 'thumbnail', 'thumb',
    'placeholder', 'default', 'untitled'
  ];

  // Check camera patterns
  if (cameraPatterns.some(pattern => pattern.test(name))) {
    return true;
  }

  // Check page context words
  if (pageWords.includes(lowerName)) {
    return true;
  }

  // Check generic words
  if (genericWords.includes(lowerName)) {
    return true;
  }

  // Pure numbers or dates (8+ digits)
  if (/^\d{8,}$/.test(name)) {
    return true;
  }

  return false;
}

/**
 * Generate descriptive filename for product image
 * @param {object} imageData - Classification data from Claude Vision
 * @param {string} imageUrl - Source image URL
 * @param {number} index - Image index (fallback)
 * @returns {string} Descriptive filename like "Product_ElliePad" or "Lifestyle_LivingRoom"
 */
function generateDescriptiveImageName(imageData, imageUrl, index) {
  // Determine category prefix
  const categoryMap = {
    'product': 'Product',
    'hero': 'Lifestyle',        // Map hero → Lifestyle
    'lifestyle': 'Lifestyle',   // Keep lifestyle → Lifestyle
    'screenshot': 'Screenshot',
  };
  const categoryPrefix = categoryMap[imageData.category] || 'Product';

  // Try URL extraction first
  let descriptiveName = extractProductNameFromUrl(imageUrl);

  // Validate URL-extracted name, reject if junk
  if (descriptiveName && isJunkName(descriptiveName)) {
    console.log(`[Image Naming] Rejected junk URL name: "${descriptiveName}" for ${imageUrl}`);
    descriptiveName = null;
  }

  // Fallback to description
  if (!descriptiveName) {
    descriptiveName = extractNameFromDescription(imageData.description);
  }

  // Final fallback to index
  if (!descriptiveName) {
    descriptiveName = String(index);
  }

  return `${categoryPrefix}_${descriptiveName}`;
}


/**
 * Classify product images with AI and return metadata for user selection.
 * Images are NOT saved to assets here — the user selects which to import on the frontend.
 */
async function classifyImagesForSelection(allImages, analysis, prefilteredImages = null) {
  if (allImages.length === 0) {
    return { classifiedImages: [], photography_style: null };
  }

  const { images, photography_style: detectedStyle } = await classifyImages(
    allImages,
    {
      business_name: analysis.business_name,
      industry: analysis.industry,
      // The classifier reads the business type off these two to decide whether a
      // screenshot of the interface is this company's product shot. An industry label
      // alone is often just "Technology"; the description is what says "software".
      description: analysis.business_description,
      maxImages: 10,
    },
    prefilteredImages,
  );

  // Return classified image metadata for frontend selection (not saved yet)
  const classifiedImages = images.map((img, index) => ({
    url: img.url,
    category: mapToStandardCategory(img.category),
    rawCategory: img.category,
    description: img.description || null,
    fileName: generateDescriptiveImageName(img, img.url, index),
  }));

  return { classifiedImages, photography_style: detectedStyle };
}

// POST /api/brand-kit/import - Crawl website and analyze brand (streams progress)
export async function POST(request) {
  // Validate auth + input before starting the stream
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  // Website scrape/analysis is FREE during onboarding (first run), but the same
  // action later from the brand-kit panel is a paid LLM run. Gate only once the
  // user has finished onboarding — keyed off the server-side onboarding flag, not
  // the request body, so it can't be spoofed.
  //
  // FREE HAS TO MEAN FREE ON BOTH SIDES. This used to waive only the gate, so a
  // zero-balance user could start the import and then be charged for it anyway —
  // the import bills ~7 credits (2 scrapes + 4 LLM calls), which is 2% of the
  // signup grant spent before the user has typed a word. A new
  // account must land on its full grant, so the same flag now also comps the
  // meter: we still record what it cost US, we just don't bill THEM.
  const onboardingDone = user ? await hasCompletedOnboarding(user.id, supabase) : true;
  if (user && onboardingDone) {
    const gate = await spendGate(user, supabase);
    if (gate) return gate;
  }

  const body = await request.json();
  let { url } = body;
  const skipImages = body?.skip_images === true;

  if (!url) {
    return NextResponse.json({ error: "URL is required" }, { status: 400 });
  }

  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    url = `https://${url}`;
  }

  try {
    new URL(url);
  } catch {
    return NextResponse.json({ error: "Invalid URL format" }, { status: 400 });
  }

  if (isBlockedUrl(url)) {
    return NextResponse.json(
      { error: "Cannot import from internal or private network addresses" },
      { status: 400 }
    );
  }

  // Stream progress events as newline-delimited JSON
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      // Scope every brand-import LLM call (analysis, visual profile, feedstock,
      // image classification) for COGS metering; the router reads this store.
      // `comped` rides on the meter, so it covers the Firecrawl scrapes too —
      // recordScrapeUsage reads the same store rather than taking a userId.
      const _usageMeter = meterForLLM({ userId: user.id, supabase }, "brand", {
        comped: !onboardingDone,
      });
      let closed = false;
      const send = (event) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          closed = true; // Client disconnected
        }
      };

      try {
        // ── Phase 1: Crawl ──
        send({ type: "progress", step: "crawl", status: "Crawling website..." });
        const phase1Start = Date.now();

        // Start visual profile analysis as soon as homepage screenshot is ready (overlaps with AI page analysis + additional pages crawl)
        let resolveVisualProfile;
        const visualProfilePromise = new Promise((resolve) => { resolveVisualProfile = resolve; });

        const crawlResult = await runWithUsageMeter(_usageMeter, () => smartCrawlBrand(url, {
          maxAdditionalPages: 3,
          onHomepageReady: (homepage) => {
            if (homepage.screenshot) {
              runWithUsageMeter(_usageMeter, () => analyzeVisualProfile(homepage.screenshot))
                .catch((err) => {
                  console.error("[Brand Import] Visual profile analysis failed:", err.message);
                  return { visual_profile: {}, ad_guidance: {} };
                })
                .then(resolveVisualProfile);
            } else {
              resolveVisualProfile({ visual_profile: {}, ad_guidance: {} });
            }
          },
        }));

        if (!crawlResult || !crawlResult.homepage) {
          send({ type: "error", error: "Failed to crawl website" });
          if (!closed) { try { controller.close(); } catch { /* already closed */ } }
          return;
        }

        const pagesCount = crawlResult.scrapedUrls?.length || 1;
        const imagesCount = crawlResult.allImages?.length || 0;
        console.log(`[Brand Import] Phase 1 (crawl): ${((Date.now() - phase1Start) / 1000).toFixed(1)}s`);
        send({ type: "progress", step: "crawl", status: `Crawled ${pagesCount} pages, found ${imagesCount} images`, done: true });

        const branding = crawlResult.homepage.branding || {};
        const logoUrl = branding.logo || branding.images?.logo || branding.images?.favicon || null;
        // Started here, awaited at the merge below, so its fetch and decode
        // overlap the model reads instead of adding to them. It never rejects.
        const logoColors = paletteFromLogoUrl(logoUrl);

        const allMarkdown = [
          crawlResult.homepage.markdown || "",
          ...(crawlResult.additionalPages || []).map(p => p.markdown || "")
        ].join("\n\n---\n\n");

        const crawlData = {
          data: [{
            markdown: allMarkdown,
            html: crawlResult.homepage.html || "",
            metadata: crawlResult.homepage.metadata || { sourceURL: url },
          }],
        };

        // Persist the raw scraped markdown alongside the URL so derived
        // feedstock fields (pain_points, use_cases, voice examples, etc.) can
        // be regenerated without re-scraping, and so the angle generation
        // pipeline can cite landing-page text verbatim as anchors. Shape
        // matches what deriveBrandFeedstock + the JSONB column expect.
        const fetchedAt = new Date().toISOString();
        const scrapedPagesWithMarkdown = [
          crawlResult.homepage.markdown
            ? {
                url: crawlResult.homepage.metadata?.sourceURL || url,
                markdown: crawlResult.homepage.markdown,
                fetched_at: fetchedAt,
              }
            : null,
          ...(crawlResult.additionalPages || []).map((p) =>
            p.markdown
              ? { url: p.url || p.metadata?.sourceURL || null, markdown: p.markdown, fetched_at: fetchedAt }
              : null,
          ),
        ].filter(Boolean);

        // ── Phase 2: Parallel AI analysis ──
        send({ type: "progress", step: "analysis", status: "Analyzing brand content..." });
        const phase2Start = Date.now();

        // ⚠️ NO CALLER PASSES skip_images ANY MORE — onboarding stopped on 2026-09-09,
        // when the import started SAVING what it classifies. The flag stays because it
        // is the right escape hatch for a caller that genuinely only wants the text
        // analysis, and honouring it costs one boolean.
        const hasImages = !skipImages && crawlResult.allImages && crawlResult.allImages.length > 0;

        // Visual profile already started via onHomepageReady callback — runs in parallel with Phase 1 Steps 2-3.
        // deriveBrandFeedstock runs here too so the LLM feedstock derivation
        // (pain_points, use_cases, brand_story, positioning_notes,
        // brand_voice_examples) doesn't add sequential latency. brand_name +
        // industry are passed as null since we don't have the analysis result
        // yet — the LLM extracts directly from scraped content, so the names
        // are nice-to-have context rather than load-bearing.
        const [textAnalysis, visualResult, prefilteredImages, derivedFeedstock] = await runWithUsageMeter(_usageMeter, () => Promise.all([
          analyzeBrandFromContent(crawlData),
          visualProfilePromise,
          hasImages ? filterImagesBySize(crawlResult.allImages) : Promise.resolve([]),
          deriveBrandFeedstock({
            brand_name: null,
            industry: null,
            scraped_pages: scrapedPagesWithMarkdown,
            review_excerpts: [],
          }).catch((err) => {
            console.error("[Brand Import] Feedstock derivation failed:", err.message);
            return { declined: true, decline_reason: err.message, pain_points: [], use_cases: [], brand_story: "", positioning_notes: "", brand_voice_examples: [] };
          }),
        ]));

        console.log(`[Brand Import] Phase 2 (analysis): ${((Date.now() - phase2Start) / 1000).toFixed(1)}s`, {
          feedstock_declined: derivedFeedstock?.declined || false,
          pain_points: derivedFeedstock?.pain_points?.length || 0,
          use_cases: derivedFeedstock?.use_cases?.length || 0,
          voice_examples: derivedFeedstock?.brand_voice_examples?.length || 0,
        });
        const contentLength = allMarkdown.length.toLocaleString();
        send({ type: "progress", step: "analysis", status: `Brand analysis complete (${contentLength} chars analyzed)`, done: true });

        const visualProfile = visualResult.visual_profile || {};
        const adGuidance = visualResult.ad_guidance || {};
        // Normalize the AI's free-text industry to one of Blot's 28 canonical
        // labels (industriesMeta.js). This is what drives Meta's special_ad_categories
        // declaration, benchmark lookup, and business-model inference — so a
        // mis-classification downstream can get an ad account banned. If the
        // classifier isn't confident, we store null and force the user to
        // pick manually (with the verify-checkbox UX gating Continue).
        // Metered like its siblings above — classifyIndustry hits the router
        // ("fast" tier), so run it inside the same usage-meter scope or the turn
        // debits nothing.
        const industryClassification = await runWithUsageMeter(_usageMeter, () =>
          classifyIndustry({
            businessName: textAnalysis.business_name,
            businessDescription: textAnalysis.business_description,
            industryHint: textAnalysis.industry,
            targetAudience: textAnalysis.target_audience,
            contentSample: allMarkdown,
          }),
        );

        const analysis = {
          ...textAnalysis,
          industry: industryClassification.label, // canonical label OR null
          industry_classification: {
            source: "ai_firecrawl",
            confidence: industryClassification.confidence,
            reasoning: industryClassification.reasoning,
          },
          colors: mergeExtractedColors(await logoColors, branding.colors, textAnalysis.colors),
          detected_fonts: branding.typography?.fontFamilies
            ? Object.values(branding.typography.fontFamilies)
            : [],
        };

        // ── Phase 3: Images + logo ──
        const phase3Start = Date.now();
        if (hasImages || logoUrl) {
          send({ type: "progress", step: "images", status: `Classifying ${imagesCount} images...` });
        }

        // Always re-fetch the logo on import. fetchAndSaveLogo demotes prior
        // logos to is_logo:false before inserting the new one, so re-scrapes
        // refresh the displayed logo even when the URL is unchanged (the file
        // behind a CDN URL can update without the URL changing).
        const [imageClassResult, logoResult] = await Promise.all([
          hasImages
            ? runWithUsageMeter(_usageMeter, () => classifyImagesForSelection(crawlResult.allImages, analysis, prefilteredImages))
                .catch((err) => {
                  console.error("[Brand Import] Image classification failed:", err.message);
                  return { classifiedImages: [], photography_style: null };
                })
            : Promise.resolve({ classifiedImages: [], photography_style: null }),
          logoUrl
            ? fetchAndSaveLogo(logoUrl, user.id, analysis?.business_name, supabase)
            : Promise.resolve({ success: false, data: null, error: null }),
        ]);

        const { classifiedImages, photography_style } = imageClassResult;

        /**
         * ⚠️⚠️ THEY ARE SAVED NOW. Until 2026-09-09 this line was the end of the road:
         * the crawl found the images, we paid Firecrawl for the pages and Claude for the
         * vision call, streamed the results to a frontend that has no selection UI, and
         * dropped every one of them. The comment above said "not saved to assets yet"
         * and there was no yet — nothing ever consumed `classified_images` to save it.
         *
         * ⚠️ THE EVENT IS STILL SENT, because the onboarding banner counts it for its
         * progress line. It is a notification now, not a handoff.
         *
         * ⚠️ ALLSETTLED, NOT ALL. One dead image URL must not cost the other nine, and
         * none of them may cost the brand kit — the import's actual job is the analysis
         * below, and a picture that failed to download is not a reason to fail it.
         */
        if (classifiedImages.length > 0) {
          send({ type: "classified_images", images: classifiedImages });

          const saved = await Promise.allSettled(
            classifiedImages.map((img, i) =>
              saveImageToAssets({
                imageUrl: img.url,
                fileName: img.fileName || `Image_${i}`,
                userId: user.id,
                supabase,
                category: img.category,
                description: img.description || null,
                sourceUrl: img.url,
                // ⚠️ NO productId, and that is the honest answer rather than an omission.
                // These come off a crawl of the whole site with nothing tying any of them
                // to a catalogue row, so they land in the library where the owner can see
                // and @-mention them. What makes an image reachable BY PRODUCT is
                // assets.product_id, which only a path that knows the product can set.
                sortOrder: i,
              }),
            ),
          );
          const ok = saved.filter((r) => r.status === "fulfilled" && r.value?.success).length;
          console.log(`[Brand Import] Saved ${ok}/${classifiedImages.length} scraped images to assets`);
        }

        if (hasImages || logoUrl) {
          const parts = [];
          if (classifiedImages.length > 0) parts.push(`${classifiedImages.length} images classified`);
          if (logoResult.success) parts.push("logo imported");
          send({ type: "progress", step: "images", status: parts.length > 0 ? parts.join(", ") : "No product images found", done: true });
        }
        console.log(`[Brand Import] Phase 3 (images+logo): ${((Date.now() - phase3Start) / 1000).toFixed(1)}s`);

        // ── Phase 4: Price matching + benchmarks + DB saves (parallel) ──
        send({ type: "progress", step: "saving", status: "Saving to brand kit..." });
        const phase4Start = Date.now();

        // ⚠️ THE WRITES MOVED TO services/brand/persistBrandKit.js, which the
        // pre-signup claim also calls. A visitor at /start has their brand read
        // before they have an account, and at signup that stored JSON has to land
        // in exactly these columns — two copies of "how a brand kit is stored" is
        // how a claimed account ends up subtly different from an imported one.
        await persistBrandKit({
          supabase,
          userId: user.id,
          url,
          analysis,
          visualProfile,
          adGuidance,
          feedstock: derivedFeedstock,
          scrapedPages: scrapedPagesWithMarkdown,
          homepageScreenshotUrl: crawlResult.homepage.screenshot || null,
          photographyStyle: photography_style,
          hasProductImages: classifiedImages.length > 0,
          // ⚠️ NO businessProfileId, DELIBERATELY. persistBrandKit resolves it via
          // ensureBusinessProfile, which also creates the BRANDING row when it is
          // missing — and it can be missing while the profile exists, because
          // Shopify hydration creates the profile on its own. Passing a
          // pre-fetched id here would skip that check, and the symptom is a brand
          // kit that saves its business row and silently drops every colour, font
          // and voice field. The read it saves is one query.
        });
        console.log(`[Brand Import] Phase 4 (save+prices+benchmarks): ${((Date.now() - phase4Start) / 1000).toFixed(1)}s`);

        send({ type: "progress", step: "saving", status: "Saved", done: true });

        // ── Final result ──
        console.log(`[Brand Import] Total: ${((Date.now() - phase1Start) / 1000).toFixed(1)}s`);
        send({
          type: "result",
          success: true,
          url,
          pagesAnalyzed: pagesCount,
          analysis,
          logo: logoResult.data,
          logoError: logoResult.error,
          classifiedImages,
          photography_style,
          visualProfile,
          timing: crawlResult.timing,
        });
      } catch (err) {
        console.error("Brand import error:", err);
        send({ type: "error", error: err.message || "Failed to import brand" });
      } finally {
        if (!closed) { try { controller.close(); } catch { /* already closed */ } }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-cache",
    },
  });
}
