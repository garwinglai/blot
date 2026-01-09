import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { scrapeWithBranding } from "@/services/scraping";
import { analyzeBrandFromContent } from "@/lib/ai/brandAnalysis";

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

// Fetch logo and save to assets
async function fetchAndSaveLogo(logoUrl, userId, businessName, supabase) {
  try {
    const response = await fetch(logoUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Blot.dev/1.0)",
      },
    });

    if (!response.ok) {
      console.error("[Logo Import] Failed to fetch:", response.status);
      return null;
    }

    const contentType = response.headers.get("content-type");
    const buffer = Buffer.from(await response.arrayBuffer());

    // Skip if too large (over 5MB) or too small (likely broken)
    if (buffer.length > 5 * 1024 * 1024 || buffer.length < 100) {
      return null;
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
      return null;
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
      return null;
    }

    // Generate signed URL
    const { data: signedUrlData, error: urlError } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 31536000); // 1 year

    if (urlError) {
      console.error("[Logo Import] Signed URL error:", urlError);
      await supabase.storage.from("assets").remove([storagePath]);
      return null;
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
      return null;
    }

    return {
      id: asset.id,
      file_name: fileName,
      url: signedUrlData.signedUrl,
    };
  } catch (error) {
    console.error("[Logo Import] Error:", error.message);
    return null;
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
    let savedLogo = null;
    if (logoUrl) {
      savedLogo = await fetchAndSaveLogo(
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
      logo: savedLogo,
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
