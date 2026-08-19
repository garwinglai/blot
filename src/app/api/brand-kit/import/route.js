import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { smartCrawlBrand } from "@/services/scraping/smartCrawl";
import { analyzeBrandFromContent, analyzeVisualProfile, classifyImages, filterImagesBySize } from "@/lib/ai";
import { meterForLLM } from "@/lib/billing/credits";
import { outOfCreditsResponse, hasCompletedOnboarding } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { classifyIndustry } from "@/lib/ai/agents/brand/classifyIndustry";
import { deriveBrandFeedstock, mergeFeedstock } from "@/services/firecrawl/deriveBrandFeedstock";
// Price matching deferred — runs after user selects images to import
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { getImageExtension } from "@/services/assets";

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
    case "screenshot":
      return "product"; // App screenshots are product images
    case "decorative":
    case "stock":
    case "logo":
    default:
      return "general"; // Everything else defaults to general
  }
}

/**
 * Merge Firecrawl-extracted colors with AI-analyzed colors.
 * Firecrawl colors are higher confidence (direct CSS extraction),
 * AI colors fill gaps when Firecrawl is incomplete.
 */
function mergeExtractedColors(firecrawlColors, aiColors) {
  const fcColors = [
    firecrawlColors?.primary,
    firecrawlColors?.secondary,
    firecrawlColors?.accent,
  ].filter(Boolean);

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
 * Logo import error codes for debugging
 */
const LOGO_ERROR = {
  FETCH_TIMEOUT: "fetch_timeout",
  FETCH_FAILED: "fetch_failed",
  TOO_LARGE: "too_large",
  TOO_SMALL: "too_small",
  INVALID_TYPE: "invalid_type",
  UPLOAD_FAILED: "upload_failed",
  URL_GENERATION_FAILED: "url_generation_failed",
  DB_INSERT_FAILED: "db_insert_failed",
};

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
 * Fetch logo and save to assets
 * Returns { success, data, error } for better error tracking
 */
async function fetchAndSaveLogo(logoUrl, userId, businessName, supabase) {
  try {
    // Add timeout to prevent hanging on slow/unresponsive servers
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

    let response;
    try {
      response = await fetch(logoUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; Blot.dev/1.0)",
        },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
    } catch (fetchError) {
      clearTimeout(timeoutId);
      const errorCode = fetchError.name === "AbortError" ? LOGO_ERROR.FETCH_TIMEOUT : LOGO_ERROR.FETCH_FAILED;
      console.error(`[Logo Import] ${errorCode}:`, fetchError.message);
      return { success: false, data: null, error: { code: errorCode, message: fetchError.message } };
    }

    if (!response.ok) {
      console.error("[Logo Import] Failed to fetch:", response.status);
      return { success: false, data: null, error: { code: LOGO_ERROR.FETCH_FAILED, message: `HTTP ${response.status}` } };
    }

    const contentType = response.headers.get("content-type");
    const buffer = Buffer.from(await response.arrayBuffer());

    // Skip if too large (over 5MB)
    if (buffer.length > 5 * 1024 * 1024) {
      console.warn("[Logo Import] Logo too large:", buffer.length);
      return { success: false, data: null, error: { code: LOGO_ERROR.TOO_LARGE, message: `${(buffer.length / 1024 / 1024).toFixed(2)}MB exceeds 5MB limit` } };
    }

    // Skip if too small (likely broken)
    if (buffer.length < 100) {
      console.warn("[Logo Import] Logo too small:", buffer.length);
      return { success: false, data: null, error: { code: LOGO_ERROR.TOO_SMALL, message: `${buffer.length} bytes (minimum 100)` } };
    }

    const ext = getImageExtension(logoUrl, contentType);
    const sanitizedName = (businessName || "brand")
      .replace(/[^a-zA-Z0-9\-]/g, "_")
      .replace(/_+/g, "_")
      .slice(0, 30);
    const fileName = `${sanitizedName}_logo${ext}`;
    const timestamp = Date.now();
    const storagePath = `${userId}/${timestamp}_${fileName}`;

    // Determine file type for database
    const isValidImage = contentType?.startsWith("image/") || ext !== ".ico";
    if (!isValidImage) {
      console.warn("[Logo Import] Invalid image type:", contentType);
      return { success: false, data: null, error: { code: LOGO_ERROR.INVALID_TYPE, message: `Content-Type: ${contentType}` } };
    }

    // Upload to Supabase storage
    const { error: uploadError } = await supabase.storage
      .from("assets")
      .upload(storagePath, buffer, {
        contentType: contentType || "image/png",
        upsert: false,
      });

    if (uploadError) {
      console.error("[Logo Import] Storage upload error:", uploadError);
      return { success: false, data: null, error: { code: LOGO_ERROR.UPLOAD_FAILED, message: uploadError.message } };
    }

    // Generate signed URL
    const { data: signedUrlData, error: urlError } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 31536000); // 1 year

    if (urlError) {
      console.error("[Logo Import] Signed URL error:", urlError);
      await supabase.storage.from("assets").remove([storagePath]);
      return { success: false, data: null, error: { code: LOGO_ERROR.URL_GENERATION_FAILED, message: urlError.message } };
    }

    // Demote any existing logos for this user to regular assets so only the
    // newly-imported one carries is_logo. Old logos stay in the assets library
    // (LogoSection's assets.find(a => a.is_logo) can only match the new one).
    // Done after the upload succeeds, so a failed fetch doesn't strip the
    // user's current logo.
    await supabase
      .from("assets")
      .update({ is_logo: false })
      .eq("user_id", userId)
      .eq("is_logo", true);

    // Save metadata to database with is_logo flag
    const { data: asset, error: dbError } = await supabase
      .from("assets")
      .insert({
        user_id: userId,
        file_name: fileName,
        file_type: "image",
        file_size: buffer.length,
        storage_path: storagePath,
        mime_type: contentType || "image/png",
        is_logo: true,
        source_url: logoUrl,
      })
      .select()
      .single();

    if (dbError) {
      console.error("[Logo Import] Database insert error:", dbError);
      await supabase.storage.from("assets").remove([storagePath]);
      return { success: false, data: null, error: { code: LOGO_ERROR.DB_INSERT_FAILED, message: dbError.message } };
    }

    return {
      success: true,
      data: {
        id: asset.id,
        file_name: fileName,
        url: signedUrlData.signedUrl,
      },
      error: null,
    };
  } catch (error) {
    console.error("[Logo Import] Unexpected error:", error.message);
    return { success: false, data: null, error: { code: "unexpected", message: error.message } };
  }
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
  // the import bills ~67 credits (2 scrapes + 4 LLM calls), which is 2% of the
  // 3,000-credit signup grant spent before the user has typed a word. A new
  // account must land on its full grant, so the same flag now also comps the
  // meter: we still record what it cost US, we just don't bill THEM.
  const onboardingDone = user ? await hasCompletedOnboarding(user.id, supabase) : true;
  if (user && onboardingDone) {
    const gate = await outOfCreditsResponse(user.id, supabase);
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

        // Skip image work entirely when skip_images was requested (Shopify users
        // pick products instead of scraped images, and skipping classify/filter
        // saves ~5-15s + Claude vision tokens).
        const hasImages = !skipImages && crawlResult.allImages && crawlResult.allImages.length > 0;

        // Visual profile already started via onHomepageReady callback — runs in parallel with Phase 1 Steps 2-3.
        // deriveBrandFeedstock runs here too so the LLM feedstock derivation
        // (pain_points, use_cases, brand_story, positioning_notes,
        // brand_voice_examples) doesn't add sequential latency. brand_name +
        // industry are passed as null since we don't have the analysis result
        // yet — the LLM extracts directly from scraped content, so the names
        // are nice-to-have context rather than load-bearing.
        const [textAnalysis, visualResult, businessProfileResult, prefilteredImages, derivedFeedstock] = await runWithUsageMeter(_usageMeter, () => Promise.all([
          analyzeBrandFromContent(crawlData),
          visualProfilePromise,
          supabase.from("business_profiles").select("id").eq("user_id", user.id).order("last_scraped_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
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
        let businessProfile = businessProfileResult.data;

        if (businessProfileResult.error) {
          console.error("[Brand Import] Failed to fetch business profile:", businessProfileResult.error);
        }

        // Create business profile + branding record if none exists (new users during onboarding)
        if (!businessProfile) {
          const { data: newBp, error: createError } = await supabase
            .from("business_profiles")
            .insert({ user_id: user.id })
            .select("id")
            .single();
          if (createError) {
            if (createError.code === "23505") {
              // Unique constraint — parallel shopify-hydrate created it first; re-fetch
              const { data: refetched } = await supabase
                .from("business_profiles")
                .select("id")
                .eq("user_id", user.id)
                .limit(1)
                .maybeSingle();
              businessProfile = refetched;
            } else {
              console.error("[Brand Import] Failed to create business profile:", createError);
            }
          } else {
            businessProfile = newBp;
            await supabase.from("branding").insert({
              business_id: newBp.id,
              brand_colors: [],
              typography_styles: [],
              brand_voice: [],
              visual_style_tags: [],
              value_props: [],
              words_to_avoid: [],
            });
          }
        }

        // Ensure branding record exists (may be missing if business_profiles was created by parallel shopify-hydrate)
        if (businessProfile) {
          const { data: existingBranding } = await supabase
            .from("branding")
            .select("id")
            .eq("business_id", businessProfile.id)
            .maybeSingle();
          if (!existingBranding) {
            await supabase.from("branding").insert({
              business_id: businessProfile.id,
              brand_colors: [],
              typography_styles: [],
              brand_voice: [],
              visual_style_tags: [],
              value_props: [],
              words_to_avoid: [],
            });
          }
        }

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
          colors: mergeExtractedColors(branding.colors, textAnalysis.colors),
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

        // Send classified images to frontend for user selection (not saved to assets yet)
        if (classifiedImages.length > 0) {
          send({ type: "classified_images", images: classifiedImages });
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

        const tailOps = [];

        // Price matching deferred — images are saved after user selection, not during import

        // Industry benchmarks
        tailOps.push(
          (async () => {
            try {
              const industryLabel = analysis.industry || "";
              if (industryLabel && businessProfile?.id) {
                const curated = lookupIndustryBenchmarks(industryLabel);
                if (curated) {
                  await supabase.from("business_profiles")
                    .update({ industry_benchmarks: curated, benchmarks_fetched_at: new Date().toISOString() })
                    .eq("id", businessProfile.id);
                }
              }
            } catch (e) {
              console.log("[Brand Import] Benchmark lookup skipped:", e.message);
            }
          })()
        );

        // DB updates (business profile + branding record)
        if (businessProfile) {
          tailOps.push(
            supabase.from("business_profiles").update({
              business_name: analysis.business_name || null,
              industry: analysis.industry || null,
              business_description: analysis.business_description || null,
              target_audience: analysis.target_audience || null,
              has_product_images: classifiedImages.length > 0,
              source_url: url,
              last_scraped_at: new Date().toISOString(),
            }).eq("id", businessProfile.id)
          );
          tailOps.push(
            supabase
              .from("branding")
              .select("id, pain_points, use_cases, brand_story, positioning_notes, brand_voice_examples")
              .eq("business_id", businessProfile.id)
              .single()
              .then(({ data: brandingRecord }) => {
                if (brandingRecord) {
                  const brandingUpdate = {
                    photography_style,
                    visual_profile: visualProfile,
                    ad_guidance: adGuidance,
                    scraped_pages: scrapedPagesWithMarkdown,
                    homepage_screenshot_url: crawlResult.homepage.screenshot || null,
                  };
                  // Persist AI-extracted brand fields (colors, typography, voice, messaging)
                  if (Array.isArray(analysis.colors) && analysis.colors.length) {
                    brandingUpdate.brand_colors = {
                      primary: analysis.colors[0] ? [{ hex: analysis.colors[0] }] : [null],
                      secondary: analysis.colors[1] ? [{ hex: analysis.colors[1] }] : [null],
                      // ⚠️ THE COLOUR THE BRAND'S OWN PAGES SIT ON, and it used to be
                      // thrown away. The analyser is told to keep neutrals out of
                      // PRIMARY/SECONDARY, which is right — they are not accents. Nothing
                      // then captured them, so a white site with two accent colours was
                      // recorded as a brand that IS those two colours, and every generated
                      // ad was painted edge to edge in them. Live 2026-08-19 on blot.dev.
                      ...(analysis.ground_color ? { neutral: [{ hex: analysis.ground_color }] } : {}),
                    };
                  }
                  if (analysis.typography_hints?.length) {
                    brandingUpdate.typography_styles = ["styles", ...analysis.typography_hints];
                  }
                  if (analysis.voice && Object.keys(analysis.voice).length) {
                    brandingUpdate.brand_voice = Object.values(analysis.voice);
                  }
                  if (analysis.tagline) {
                    brandingUpdate.tagline = analysis.tagline;
                  }
                  if (analysis.value_props?.length) {
                    brandingUpdate.value_props = analysis.value_props;
                  }
                  if (analysis.words_to_avoid?.length) {
                    brandingUpdate.words_to_avoid = analysis.words_to_avoid;
                  }
                  // Merge derived feedstock with existing values — user edits
                  // win, derived fills gaps. mergeFeedstock handles the
                  // "non-empty existing wins" logic so re-imports never clobber
                  // hand-curated copy.
                  if (derivedFeedstock && !derivedFeedstock.declined) {
                    const merged = mergeFeedstock(brandingRecord, derivedFeedstock);
                    brandingUpdate.pain_points = merged.pain_points;
                    brandingUpdate.use_cases = merged.use_cases;
                    brandingUpdate.brand_story = merged.brand_story;
                    brandingUpdate.positioning_notes = merged.positioning_notes;
                    brandingUpdate.brand_voice_examples = merged.brand_voice_examples;
                  }
                  return supabase.from("branding").update(brandingUpdate).eq("id", brandingRecord.id);
                }
              })
          );
        }

        await Promise.all(tailOps);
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
