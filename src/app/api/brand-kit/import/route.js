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
import { fetchAndSaveLogo, persistBrandKit } from "@/services/brand/persistBrandKit";
import { readUserLocks } from "@/services/brand/brandingLocks";
import { isLocked } from "@/lib/brand/lockedFields";
import { clearUnlockedFacts } from "@/services/brand/businessFacts";
import { paletteFromLogoUrl } from "@/services/brand/logoPalette";
import { allMarkdownFrom, scrapedPagesFrom } from "@/services/brand/crawlToBrandInput";
import { brandAnalysisFrom } from "@/services/brand/brandAnalysisRecord";
import { saveImageToAssets } from "@/services/assets";

/**
 * Map AI-generated categories to our simplified category system
 * AI returns: product, hero, lifestyle, screenshot, decorative, stock, logo
 * We use: product, lifestyle, screenshot, general
 */
function mapToStandardCategory(aiCategory) {
  switch (aiCategory) {
    case "product":
      return "product";
    case "hero":
      return "lifestyle"; // Hero images are lifestyle shots
    case "lifestyle":
      return "lifestyle";
    // productAssets.js counts "screenshot" as a product picture, and keeping it
    // distinct is how a software business's assets differ from a physical product's.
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

  if (cameraPatterns.some(pattern => pattern.test(name))) {
    return true;
  }

  if (pageWords.includes(lowerName)) {
    return true;
  }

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
    'lifestyle': 'Lifestyle',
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
 * Classify product images with AI and return their metadata. The caller saves them.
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
  // Free has to mean free on both sides. The same flag also comps the meter below,
  // so the cost is still recorded but a new account keeps its full grant.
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

      // The owner's locks, read alongside the crawl. Only the logo is decided
      // here; persistBrandKit reads them again for the columns it writes.
      const locksPromise = user ? readUserLocks(supabase, user.id) : Promise.resolve(null);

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

        const allMarkdown = allMarkdownFrom(crawlResult);

        const crawlData = {
          data: [{
            markdown: allMarkdown,
            html: crawlResult.homepage.html || "",
            metadata: crawlResult.homepage.metadata || { sourceURL: url },
          }],
        };

        // Persist the raw scraped markdown alongside the URL so derived
        // feedstock fields (positioning notes, voice examples) can
        // be regenerated without re-scraping, and so the angle generation
        // pipeline can cite landing-page text verbatim as anchors.
        //
        // ⚠️ Shared with the pre-signup read. See crawlToBrandInput: this used
        // to be a second copy of the same shaping, and the two had to be fixed
        // by hand together.
        const scrapedPagesWithMarkdown = scrapedPagesFrom(crawlResult, url);

        // ── Phase 2: Parallel AI analysis ──
        send({ type: "progress", step: "analysis", status: "Analyzing brand content..." });
        const phase2Start = Date.now();

        // No caller passes skip_images today. It stays as an escape hatch for a
        // caller that only wants the text analysis.
        const hasImages = !skipImages && crawlResult.allImages && crawlResult.allImages.length > 0;

        // Visual profile already started via onHomepageReady callback — runs in parallel with Phase 1 Steps 2-3.
        // deriveBrandFeedstock runs here too so the LLM feedstock derivation
        // (positioning_notes, brand_voice_examples) doesn't add sequential latency. brand_name +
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
            // `derivation_failed` so the brand kit does not tell the owner their
            // site was missing these. See _emptyResult in deriveBrandFeedstock.
            return { declined: true, derivation_failed: true, decline_reason: err.message, positioning_notes: "", brand_voice_examples: [] };
          }),
        ]));

        console.log(`[Brand Import] Phase 2 (analysis): ${((Date.now() - phase2Start) / 1000).toFixed(1)}s`, {
          feedstock_declined: derivedFeedstock?.declined || false,
          positioning: Boolean(derivedFeedstock?.positioning_notes),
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

        const analysis = brandAnalysisFrom({
          textAnalysis,
          industry: industryClassification,
          branding,
          logoColors: await logoColors,
        });

        // ── Phase 3: Images + logo ──
        const phase3Start = Date.now();
        if (hasImages || logoUrl) {
          send({ type: "progress", step: "images", status: `Classifying ${imagesCount} images...` });
        }

        // Always re-fetch the logo on import. fetchAndSaveLogo demotes prior
        // logos to is_logo:false before inserting the new one, so re-scrapes
        // refresh the displayed logo even when the URL is unchanged (the file
        // behind a CDN URL can update without the URL changing). Unless the owner
        // locked their logo, in which case the one they chose stays.
        const logoLocked = isLocked(await locksPromise, "logo");
        const [imageClassResult, logoResult] = await Promise.all([
          hasImages
            ? runWithUsageMeter(_usageMeter, () => classifyImagesForSelection(crawlResult.allImages, analysis, prefilteredImages))
                .catch((err) => {
                  console.error("[Brand Import] Image classification failed:", err.message);
                  return { classifiedImages: [], photography_style: null };
                })
            : Promise.resolve({ classifiedImages: [], photography_style: null }),
          logoUrl && !logoLocked
            ? fetchAndSaveLogo(logoUrl, user.id, analysis?.business_name, supabase)
            : Promise.resolve({ success: false, data: null, error: null }),
        ]);

        const { classifiedImages, photography_style } = imageClassResult;

        /**
         * Classified images are saved here. The classified_images event is a
         * notification, not a handoff for the client to save.
         *
         * ⚠️ allSettled, not all. One dead image URL must not cost the other images,
         * and none of them may fail the brand kit save below.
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
                // No productId on purpose. A site-wide crawl ties nothing to a catalogue
                // row, so these land in the library. Only a path that knows the product
                // sets assets.product_id.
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

        // ── Phase 4: Benchmarks + DB saves ──
        send({ type: "progress", step: "saving", status: "Saving to brand kit..." });
        const phase4Start = Date.now();

        // persistBrandKit is shared with the pre-signup claim, so a claimed account
        // stores its brand kit in exactly the same columns as an imported one.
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
          // ⚠️ No businessProfileId, on purpose. persistBrandKit then resolves it via
          // ensureBusinessProfile, which also creates a missing BRANDING row (Shopify
          // hydration can create the profile alone). Passing an id skips that check,
          // and every colour, font and voice field is silently dropped.
        });
        console.log(`[Brand Import] Phase 4 (save+prices+benchmarks): ${((Date.now() - phase4Start) / 1000).toFixed(1)}s`);
        // A new site read replaces Business Context: unlocked facts go here, and the brand kit
        // starts the deep read itself (POST /api/brand-kit/facts), so this stream does not wait on it.
        await clearUnlockedFacts(supabase, { userId: user.id, locks: await locksPromise });
        await supabase.from("business_profiles").update({ facts_status: null }).eq("user_id", user.id);

        send({ type: "progress", step: "saving", status: "Saved", done: true });

        // ── Final result ──
        console.log(`[Brand Import] Total: ${((Date.now() - phase1Start) / 1000).toFixed(1)}s`);
        send({
          type: "result",
          success: true,
          url,
          pagesAnalyzed: pagesCount,
          // ⚠️ Travels so the brand kit's "we couldn't pull these from your
          // site" banner can stay off the four feedstock fields when the thing
          // that reads them never ran. See DERIVED_COLUMNS in scrapeGaps.
          feedstockDerivationFailed: Boolean(derivedFeedstock?.derivation_failed),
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
