import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { smartCrawlBrand } from "@/services/scraping/smartCrawl";
import { analyzeBrandFromContent } from "@/lib/ai/brandAnalysis";
import { analyzeVisualProfile } from "@/lib/ai/visualProfileAnalysis";
import { classifyImages } from "@/lib/ai/imageClassification";

/**
 * SSRF Protection - Block requests to internal/private networks
 */
const BLOCKED_HOSTS = [
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
];

const BLOCKED_PREFIXES = [
  "10.",
  "192.168.",
  "172.16.",
  "172.17.",
  "172.18.",
  "172.19.",
  "172.20.",
  "172.21.",
  "172.22.",
  "172.23.",
  "172.24.",
  "172.25.",
  "172.26.",
  "172.27.",
  "172.28.",
  "172.29.",
  "172.30.",
  "172.31.",
  "169.254.", // Link-local
  "fc00:", // IPv6 private
  "fd00:", // IPv6 private
  "fe80:", // IPv6 link-local
];

function isBlockedUrl(url) {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();

    // Check exact matches
    if (BLOCKED_HOSTS.includes(hostname)) {
      return true;
    }

    // Check prefix matches (private IP ranges)
    for (const prefix of BLOCKED_PREFIXES) {
      if (hostname.startsWith(prefix)) {
        return true;
      }
    }

    // Block .local domains
    if (hostname.endsWith(".local") || hostname.endsWith(".internal")) {
      return true;
    }

    return false;
  } catch {
    return true; // Block on parse error
  }
}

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

// POST /api/brand-kit/import - Crawl website and analyze brand
export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    const body = await request.json();
    let { url } = body;

    if (!url) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    // Add https:// if no protocol specified
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      url = `https://${url}`;
    }

    // Validate URL format
    try {
      new URL(url);
    } catch {
      return NextResponse.json({ error: "Invalid URL format" }, { status: 400 });
    }

    // SSRF Protection - Block internal/private network requests
    if (isBlockedUrl(url)) {
      return NextResponse.json(
        { error: "Cannot import from internal or private network addresses" },
        { status: 400 }
      );
    }

    // Scrape website with smartCrawl (multi-page)
    const crawlResult = await smartCrawlBrand(url, { maxAdditionalPages: 3 });

    if (!crawlResult || !crawlResult.homepage) {
      return NextResponse.json(
        { error: "Failed to crawl website" },
        { status: 500 }
      );
    }

    // Extract branding data from homepage (colors, logo, fonts)
    const branding = crawlResult.homepage.branding || {};
    const logoUrl = branding.logo || branding.images?.logo || branding.images?.favicon || null;

    // Combine markdown from all pages for Claude analysis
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

    // Analyze text content with Claude for business context, voice, tagline, value props
    const textAnalysis = await analyzeBrandFromContent(crawlData);

    // Combine branding extraction with text analysis
    const analysis = {
      ...textAnalysis,
      // Override colors with Firecrawl branding extraction (CSS-aware, more accurate)
      colors: branding.colors?.primary
        ? [branding.colors.primary, branding.colors.secondary || branding.colors.accent].filter(Boolean)
        : textAnalysis.colors,
      // Include detected fonts from branding
      detected_fonts: branding.typography?.fontFamilies
        ? Object.values(branding.typography.fontFamilies)
        : [],
    };

    // Get business_profiles record to update business_type
    const { data: businessProfile, error: bpError } = await supabase
      .from("business_profiles")
      .select("id")
      .eq("user_id", user.id)
      .single();

    if (bpError) {
      console.error("[Brand Import] Failed to fetch business profile:", bpError);
    }

    // Analyze homepage screenshot with Claude Vision for visual profile
    let visualProfile = {};
    let adGuidance = {};
    if (crawlResult.homepage.screenshot) {
      try {
        const visualAnalysis = await analyzeVisualProfile(crawlResult.homepage.screenshot);
        visualProfile = visualAnalysis.visual_profile || {};
        adGuidance = visualAnalysis.ad_guidance || {};
      } catch (error) {
        console.error("[Brand Import] Visual profile analysis failed:", error.message);
      }
    }

    // Classify product images with Claude Vision
    let productImages = [];
    let photography_style = null;
    if (crawlResult.allImages && crawlResult.allImages.length > 0) {
      try {
        const { images, photography_style: detectedStyle } = await classifyImages(
          crawlResult.allImages,
          {
            business_name: analysis.business_name,
            industry: analysis.industry,
            maxImages: 5, // Save top 5 product images (pre-sorted by URL scoring)
          }
        );
        photography_style = detectedStyle;

        // Fetch and save classified images
        const savedImages = await Promise.allSettled(
          images.map((img, index) =>
            fetchAndSaveProductImage(img.url, img, user.id, index, supabase)
          )
        );

        productImages = savedImages
          .filter(result => result.status === "fulfilled" && result.value.success)
          .map(result => result.value.data);
      } catch (error) {
        console.error("[Brand Import] Image classification failed:", error.message);
      }
    }

    // Update business_profiles with business_type and has_product_images
    if (businessProfile) {
      await supabase
        .from("business_profiles")
        .update({
          business_type: crawlResult.pageAnalysis?.business_type || null,
          has_product_images: productImages.length > 0,
        })
        .eq("id", businessProfile.id);
    }

    // Update branding with visual profile, photography style, and scraped pages
    const { data: brandingRecord } = await supabase
      .from("branding")
      .select("id")
      .eq("business_id", businessProfile?.id)
      .single();

    if (brandingRecord) {
      await supabase
        .from("branding")
        .update({
          photography_style,
          visual_profile: visualProfile,
          ad_guidance: adGuidance,
          scraped_pages: crawlResult.scrapedUrls || [url],
          homepage_screenshot_url: crawlResult.homepage.screenshot || null,
        })
        .eq("id", brandingRecord.id);
    }

    // Fetch and save logo if found
    let logoResult = { success: false, data: null, error: null };
    if (logoUrl) {
      logoResult = await fetchAndSaveLogo(
        logoUrl,
        user.id,
        analysis?.business_name,
        supabase
      );
    }

    return NextResponse.json({
      success: true,
      url,
      pagesAnalyzed: crawlResult.scrapedUrls?.length || 1,
      analysis,
      logo: logoResult.data,
      logoError: logoResult.error,
      productImages,
      photography_style,
      business_type: crawlResult.pageAnalysis?.business_type,
      visualProfile,
      timing: crawlResult.timing,
    });
  } catch (error) {
    console.error("Brand import error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to import brand" },
      { status: 500 }
    );
  }
}
