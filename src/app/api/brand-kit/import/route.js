import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { scrapeWithBranding } from "@/services/scraping";
import { analyzeBrandFromContent } from "@/lib/ai/brandAnalysis";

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

    // Scrape homepage with branding format
    const scrapeResult = await scrapeWithBranding(url);

    // Firecrawl returns Document directly (not wrapped in success object)
    if (!scrapeResult || (!scrapeResult.markdown && !scrapeResult.branding)) {
      return NextResponse.json(
        { error: "Failed to scrape website" },
        { status: 500 }
      );
    }

    // Extract branding data from Firecrawl (colors, logo, fonts)
    const branding = scrapeResult.branding || {};

    // Get logo URL from branding, fallback to images.logo or favicon
    const logoUrl = branding.logo || branding.images?.logo || branding.images?.favicon || null;

    // Analyze text content with Claude for business context, voice, words to avoid
    const crawlData = {
      data: [{
        markdown: scrapeResult.markdown || "",
        html: "",
        metadata: scrapeResult.metadata || { sourceURL: url },
      }],
    };
    const textAnalysis = await analyzeBrandFromContent(crawlData);

    // Combine branding extraction with text analysis
    // Branding format provides: colors, logo, fonts
    // Claude provides: business context, voice, words to avoid, typography hints
    const analysis = {
      ...textAnalysis,
      // Override colors with branding extraction (CSS-aware, more accurate)
      colors: branding.colors?.primary
        ? [branding.colors.primary, branding.colors.secondary || branding.colors.accent].filter(Boolean)
        : textAnalysis.colors,
      // Include detected fonts from branding
      detected_fonts: branding.typography?.fontFamilies
        ? Object.values(branding.typography.fontFamilies)
        : [],
    };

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
      pagesAnalyzed: 1,
      analysis,
      logo: logoResult.data, // Backward compatible - null if failed
      logoError: logoResult.error, // New: structured error info for debugging
      branding, // Include raw branding data for debugging
    });
  } catch (error) {
    console.error("Brand import error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to import brand" },
      { status: 500 }
    );
  }
}
