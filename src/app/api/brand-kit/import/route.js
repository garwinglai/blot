import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { smartCrawlBrand } from "@/services/scraping/smartCrawl";
import { analyzeBrandFromContent, analyzeVisualProfile, classifyImages, filterImagesBySize } from "@/lib/ai";
import { extractPricesFromCrawl, matchPricesToAssets } from "@/services/scraping/priceScraper";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";

// Helper to get file extension from URL or content-type
function getImageExtension(url, contentType) {
  // Try from content-type first
  const mimeToExt = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "image/x-icon": ".ico",
    "image/vnd.microsoft.icon": ".ico",
  };
  if (contentType && mimeToExt[contentType]) {
    return mimeToExt[contentType];
  }

  // Try from URL
  const urlPath = new URL(url).pathname;
  const ext = urlPath.match(/\.(png|jpg|jpeg|gif|webp|svg|ico)$/i)?.[0];
  return ext?.toLowerCase() || ".png"; // Default to png
}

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
 * Fetch product image and save to assets
 * Returns { success, data, error } for better error tracking
 */
async function fetchAndSaveProductImage(imageUrl, imageData, userId, index, supabase) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

    let response;
    try {
      response = await fetch(imageUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; Blot.dev/1.0)",
        },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
    } catch (fetchError) {
      clearTimeout(timeoutId);
      console.error(`[Product Image] Fetch error for ${imageUrl}:`, fetchError.message);
      return { success: false, data: null, error: fetchError.message };
    }

    if (!response.ok) {
      console.error(`[Product Image] HTTP ${response.status} for ${imageUrl}`);
      return { success: false, data: null, error: `HTTP ${response.status}` };
    }

    const contentType = response.headers.get("content-type");
    const buffer = Buffer.from(await response.arrayBuffer());

    // Skip if too large (over 10MB)
    if (buffer.length > 10 * 1024 * 1024) {
      console.warn(`[Product Image] Too large: ${(buffer.length / 1024 / 1024).toFixed(2)}MB`);
      return { success: false, data: null, error: "Too large (>10MB)" };
    }

    // Skip if too small (likely broken)
    if (buffer.length < 100) {
      console.warn(`[Product Image] Too small: ${buffer.length} bytes`);
      return { success: false, data: null, error: "Too small (<100 bytes)" };
    }

    const ext = getImageExtension(imageUrl, contentType);
    const descriptiveName = generateDescriptiveImageName(imageData, imageUrl, index);
    const fileName = `${descriptiveName}${ext}`;
    const timestamp = Date.now();
    const storagePath = `${userId}/${timestamp}_${fileName}`;

    // Upload to Supabase storage
    const { error: uploadError } = await supabase.storage
      .from("assets")
      .upload(storagePath, buffer, {
        contentType: contentType || "image/jpeg",
        upsert: false,
      });

    if (uploadError) {
      console.error("[Product Image] Storage upload error:", uploadError);
      return { success: false, data: null, error: uploadError.message };
    }

    // Generate signed URL
    const { data: signedUrlData, error: urlError } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 31536000); // 1 year

    if (urlError) {
      console.error("[Product Image] Signed URL error:", urlError);
      await supabase.storage.from("assets").remove([storagePath]);
      return { success: false, data: null, error: urlError.message };
    }

    // Calculate resolution score for quality tracking
    // This is a simplified score - could be enhanced with actual image dimensions
    const fileSizeMB = buffer.length / (1024 * 1024);
    const resolution_score = Math.min(100, Math.round((fileSizeMB / 5) * 100)); // 5MB = 100 score

    // Map AI category to our simplified category system
    const standardCategory = mapToStandardCategory(imageData.category);

    // Save metadata to database with category and description
    const { data: asset, error: dbError } = await supabase
      .from("assets")
      .insert({
        user_id: userId,
        file_name: fileName,
        file_type: "image",
        file_size: buffer.length,
        storage_path: storagePath,
        mime_type: contentType || "image/jpeg",
        is_logo: false,
        asset_category: standardCategory,
        source_url: imageUrl,
        description: imageData.description || null,
        resolution_score,
      })
      .select()
      .single();

    if (dbError) {
      console.error("[Product Image] Database insert error:", dbError);
      await supabase.storage.from("assets").remove([storagePath]);
      return { success: false, data: null, error: dbError.message };
    }

    return {
      success: true,
      data: {
        id: asset.id,
        file_name: fileName,
        url: signedUrlData.signedUrl,
        category: imageData.category,
        description: imageData.description,
      },
      error: null,
    };
  } catch (error) {
    console.error("[Product Image] Unexpected error:", error.message);
    return { success: false, data: null, error: error.message };
  }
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
 * Classify product images with AI and save them to storage
 * Wraps classifyImages + fetchAndSaveProductImage for parallel execution
 */
async function classifyAndSaveImages(allImages, analysis, userId, supabase, prefilteredImages = null) {
  // Deduplicate: skip images whose source_url already exists for this user
  const { data: existingAssets } = await supabase
    .from("assets")
    .select("source_url")
    .eq("user_id", userId)
    .not("source_url", "is", null);

  const existingUrls = new Set((existingAssets || []).map(a => a.source_url));
  const newImages = allImages.filter(url => !existingUrls.has(url));

  if (newImages.length === 0) {
    return { productImages: [], photography_style: null };
  }

  // If we have pre-filtered images, filter out any that were deduped
  const dedupedUrls = new Set(newImages);
  const filteredPrefilteredImages = prefilteredImages
    ? prefilteredImages.filter(img => dedupedUrls.has(img.url))
    : null;

  const { images, photography_style: detectedStyle } = await classifyImages(
    newImages,
    {
      business_name: analysis.business_name,
      industry: analysis.industry,
      maxImages: 10,
    },
    filteredPrefilteredImages,
  );

  const savedImages = await Promise.allSettled(
    images.map((img, index) =>
      fetchAndSaveProductImage(img.url, img, userId, index, supabase)
    )
  );

  const productImages = savedImages
    .filter(result => result.status === "fulfilled" && result.value.success)
    .map(result => result.value.data);

  return { productImages, photography_style: detectedStyle };
}

// POST /api/brand-kit/import - Crawl website and analyze brand (streams progress)
export async function POST(request) {
  // Validate auth + input before starting the stream
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  const body = await request.json();
  let { url, skipPriceScraping } = body;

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
      const send = (event) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };

      try {
        // ── Phase 1: Crawl ──
        send({ type: "progress", step: "crawl", status: "Crawling website..." });
        const phase1Start = Date.now();

        // Start visual profile analysis as soon as homepage screenshot is ready (overlaps with AI page analysis + additional pages crawl)
        let resolveVisualProfile;
        const visualProfilePromise = new Promise((resolve) => { resolveVisualProfile = resolve; });

        const crawlResult = await smartCrawlBrand(url, {
          maxAdditionalPages: 3,
          onHomepageReady: (homepage) => {
            if (homepage.screenshot) {
              analyzeVisualProfile(homepage.screenshot)
                .catch((err) => {
                  console.error("[Brand Import] Visual profile analysis failed:", err.message);
                  return { visual_profile: {}, ad_guidance: {} };
                })
                .then(resolveVisualProfile);
            } else {
              resolveVisualProfile({ visual_profile: {}, ad_guidance: {} });
            }
          },
        });

        if (!crawlResult || !crawlResult.homepage) {
          send({ type: "error", error: "Failed to crawl website" });
          controller.close();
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
            html: "",
            metadata: crawlResult.homepage.metadata || { sourceURL: url },
          }],
        };

        // ── Phase 2: Parallel AI analysis ──
        send({ type: "progress", step: "analysis", status: "Analyzing brand content..." });
        const phase2Start = Date.now();

        const hasImages = crawlResult.allImages && crawlResult.allImages.length > 0;

        // Visual profile already started via onHomepageReady callback — runs in parallel with Phase 1 Steps 2-3
        const [textAnalysis, visualResult, businessProfileResult, prefilteredImages, extractedPrices] = await Promise.all([
          analyzeBrandFromContent(crawlData),
          visualProfilePromise,
          supabase.from("business_profiles").select("id").eq("user_id", user.id).order("last_scraped_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
          hasImages ? filterImagesBySize(crawlResult.allImages) : Promise.resolve([]),
          skipPriceScraping ? Promise.resolve([]) : extractPricesFromCrawl(crawlResult).catch(() => []),
        ]);

        console.log(`[Brand Import] Phase 2 (analysis): ${((Date.now() - phase2Start) / 1000).toFixed(1)}s`);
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
            console.error("[Brand Import] Failed to create business profile:", createError);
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

        const analysis = {
          ...textAnalysis,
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

        // Check if logo already exists for this user (dedup on re-scrape)
        let logoAlreadyExists = false;
        if (logoUrl) {
          const { data: existingLogo } = await supabase
            .from("assets")
            .select("id")
            .eq("user_id", user.id)
            .eq("is_logo", true)
            .eq("source_url", logoUrl)
            .limit(1)
            .maybeSingle();
          logoAlreadyExists = !!existingLogo;
        }

        const [imageClassResult, logoResult] = await Promise.all([
          hasImages
            ? classifyAndSaveImages(crawlResult.allImages, analysis, user.id, supabase, prefilteredImages)
                .catch((err) => {
                  console.error("[Brand Import] Image classification failed:", err.message);
                  return { productImages: [], photography_style: null };
                })
            : Promise.resolve({ productImages: [], photography_style: null }),
          logoUrl && !logoAlreadyExists
            ? fetchAndSaveLogo(logoUrl, user.id, analysis?.business_name, supabase)
            : Promise.resolve({ success: false, data: null, error: null }),
        ]);

        const { productImages, photography_style } = imageClassResult;

        if (hasImages || logoUrl) {
          const parts = [];
          if (productImages.length > 0) parts.push(`${productImages.length} product images saved`);
          if (logoResult.success) parts.push("logo imported");
          send({ type: "progress", step: "images", status: parts.length > 0 ? parts.join(", ") : "No product images found", done: true });
        }
        console.log(`[Brand Import] Phase 3 (images+logo): ${((Date.now() - phase3Start) / 1000).toFixed(1)}s`);

        // ── Phase 4: Price matching + benchmarks + DB saves (parallel) ──
        send({ type: "progress", step: "saving", status: "Saving to brand kit..." });
        const phase4Start = Date.now();

        const tailOps = [];

        // Price matching (extraction ran in Phase 2, skipped for Shopify users)
        if (extractedPrices.length > 0 && !skipPriceScraping) {
          tailOps.push(
            (async () => {
              try {
                const { data: savedAssets } = await supabase
                  .from("assets")
                  .select("id, file_name, source_url, description, asset_category")
                  .eq("user_id", user.id)
                  .in("asset_category", ["product", "hero", "lifestyle"]);
                if (savedAssets?.length > 0) {
                  const result = await matchPricesToAssets(extractedPrices, savedAssets, supabase);
                  console.log(`[Brand Import] Price scraping: ${result.matched}/${result.total} prices matched`);
                }
              } catch (e) {
                console.log("[Brand Import] Price matching skipped:", e.message);
              }
            })()
          );
        }

        // Industry benchmarks
        tailOps.push(
          (async () => {
            try {
              const industryLabel = analysis.industry || analysis.industry_category || "";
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
              business_type: crawlResult.pageAnalysis?.business_type || null,
              has_product_images: productImages.length > 0,
              source_url: url,
              last_scraped_at: new Date().toISOString(),
            }).eq("id", businessProfile.id)
          );
          tailOps.push(
            supabase.from("branding").select("id").eq("business_id", businessProfile.id).single()
              .then(({ data: brandingRecord }) => {
                if (brandingRecord) {
                  const brandingUpdate = {
                    photography_style,
                    visual_profile: visualProfile,
                    ad_guidance: adGuidance,
                    scraped_pages: crawlResult.scrapedUrls || [url],
                    homepage_screenshot_url: crawlResult.homepage.screenshot || null,
                  };
                  // Persist AI-extracted brand fields (colors, typography, voice, messaging)
                  if (Array.isArray(analysis.colors) && analysis.colors.length) {
                    brandingUpdate.brand_colors = {
                      primary: analysis.colors[0] ? [{ hex: analysis.colors[0] }] : [null],
                      secondary: analysis.colors[1] ? [{ hex: analysis.colors[1] }] : [null],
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
          productImages,
          photography_style,
          business_type: crawlResult.pageAnalysis?.business_type,
          visualProfile,
          timing: crawlResult.timing,
        });
      } catch (err) {
        console.error("Brand import error:", err);
        send({ type: "error", error: err.message || "Failed to import brand" });
      } finally {
        controller.close();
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
