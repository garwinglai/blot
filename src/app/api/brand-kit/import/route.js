import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { crawlWebsite } from "@/services/scraping";
import { analyzeBrandFromContent, extractLogoUrl } from "@/lib/ai/brandAnalysis";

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

    // Save metadata to database
    const { data: asset, error: dbError } = await supabase
      .from("assets")
      .insert({
        user_id: userId,
        file_name: fileName,
        file_type: "image",
        file_size: buffer.length,
        storage_path: storagePath,
        mime_type: contentType || "image/png",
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

    // Crawl the website (multiple pages)
    const crawlData = await crawlWebsite(url, { limit: 10 });

    if (!crawlData.success) {
      return NextResponse.json(
        { error: "Failed to crawl website" },
        { status: 500 }
      );
    }

    // Firecrawl strips the <head> section, so fetch raw HTML for logo extraction
    let logoUrl = null;
    try {
      const rawHtmlResponse = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Blot.dev/1.0)" },
      });
      if (rawHtmlResponse.ok) {
        const rawHtml = await rawHtmlResponse.text();
        logoUrl = extractLogoUrl(rawHtml, url);
      }
    } catch {
      // Silently fail - logo extraction is optional
    }

    // Analyze with Claude - passing all crawled pages
    const analysis = await analyzeBrandFromContent(crawlData);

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
      pagesAnalyzed: crawlData.data?.length || 1,
      analysis,
      logo: savedLogo,
    });
  } catch (error) {
    console.error("Brand import error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to import brand" },
      { status: 500 }
    );
  }
}
