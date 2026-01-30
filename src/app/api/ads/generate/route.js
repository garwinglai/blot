/**
 * Ad Generation API
 *
 * POST /api/ads/generate
 *
 * Generates premium, cohesive ads using the pipeline.
 * Requires a brand kit to be set up first.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { runPipeline, getPipelineSteps } from "@/lib/ads/pipeline/pipeline";

/**
 * GET - Return pipeline info
 */
export async function GET() {
  return NextResponse.json({
    steps: getPipelineSteps(),
    description: "Ad Generation Pipeline - Premium cohesive ads",
  });
}

/**
 * POST - Generate ad
 */
export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    // BUG-3: Wrap request.json() in try/catch for proper error handling
    let body;
    try {
      body = await request.json();
    } catch (e) {
      return NextResponse.json(
        { error: "Invalid JSON body" },
        { status: 400 }
      );
    }

    const {
      branding_id,
      product_focus,
      ad_goal = "awareness",
      platform = "instagram",
      format = "square",
      promo_text,
      custom_instructions,
      mode = "simple_overlay",  // "simple_overlay" | "full" - defaulting to simple for testing
    } = body;

    // Validate required fields
    if (!branding_id) {
      return NextResponse.json(
        { error: "branding_id is required" },
        { status: 400 }
      );
    }

    // Validate ad_goal
    const validGoals = ["awareness", "conversion", "promo"];
    if (!validGoals.includes(ad_goal)) {
      return NextResponse.json(
        { error: `ad_goal must be one of: ${validGoals.join(", ")}` },
        { status: 400 }
      );
    }

    // Validate platform
    const validPlatforms = ["instagram", "facebook", "google", "linkedin", "twitter"];
    if (!validPlatforms.includes(platform)) {
      return NextResponse.json(
        { error: `platform must be one of: ${validPlatforms.join(", ")}` },
        { status: 400 }
      );
    }

    // Validate format
    const validFormats = ["square", "landscape", "portrait"];
    if (!validFormats.includes(format)) {
      return NextResponse.json(
        { error: `format must be one of: ${validFormats.join(", ")}` },
        { status: 400 }
      );
    }

    console.log(`[Generate] Starting for branding ${branding_id}, goal: ${ad_goal}, format: ${format}`);

    // Fetch brand kit with all related data
    const brandKit = await fetchBrandKit(branding_id, user.id, supabase);

    if (!brandKit) {
      return NextResponse.json(
        { error: "Brand kit not found or access denied" },
        { status: 404 }
      );
    }

    console.log(`[Generate] Brand: ${brandKit.business_name}, Assets: ${brandKit.assets?.length || 0}`);

    // Simple overlay mode - just lifestyle photo + text
    if (mode === "simple_overlay") {
      console.log("[Generate] Using simple overlay mode (lifestyle photo + text only)");

      const { runSimpleOverlay } = await import("@/lib/ads/pipeline/simpleOverlay");

      try {
        const result = await runSimpleOverlay({
          brandKit,
          ad_goal,
          platform,
          format,
          promo_text,
        }, supabase, user.id);

        console.log(`[Generate] ✅ Simple overlay complete!`);
        console.log(`[Generate] 🖼️  IMAGE URL: ${result.image_url}`);
        console.log(`[Generate] ⏱️  Duration: ${result.duration_ms}ms`);

        return NextResponse.json({
          success: true,
          mode: "simple_overlay",
          ad: {
            id: null, // No DB record for simple overlay
            image_url: result.image_url,
            image_width: result.width,
            image_height: result.height,
            status: "completed",
          },
          copy: result.copy,
          lifestyle_photo: result.lifestyle_photo,
          duration_ms: result.duration_ms,
        });
      } catch (error) {
        console.error("[Generate] Simple overlay failed:", error.message);
        return NextResponse.json(
          { error: error.message },
          { status: 500 }
        );
      }
    }

    // Full pipeline mode (default)
    const result = await runPipeline(
      {
        brandKit,
        product_focus,
        ad_goal,
        platform,
        format,
        promo_text,
        custom_instructions,
      },
      supabase,
      user.id
    );

    console.log(`[Generate] Complete: ${result.id} in ${result.duration_ms}ms`);

    // Return result with ad object for UI compatibility
    return NextResponse.json({
      success: true,
      // Ad object expected by useAdGenerator hook
      ad: {
        id: result.id,
        image_url: result.image_url,
        image_width: result.context?.canvas?.width,
        image_height: result.context?.canvas?.height,
        status: result.status,
        original_prompt: result.context?.analysis?.approach || `${ad_goal} ad`,
        title: brandKit?.business_name ? `${brandKit.business_name} Ad` : "Generated Ad",
      },
      duration_ms: result.duration_ms,
      // Include key outputs for debugging/analytics
      analysis: result.context.analysis,
      creative_direction: result.context.creativeDirection,
      layout: result.context.layout,
      copy: result.context.copy,
      hero: result.context.hero,
      background: result.context.background,
      elements: result.context.elements,
      composite: result.context.composite ? {
        layerCount: result.context.composite.layerCount,
        width: result.context.composite.width,
        height: result.context.composite.height,
      } : null,
      quality_scores: result.context.qualityScores,
      typography: result.context.typography ? {
        techniques: result.context.typography.techniques,
        fontsUsed: result.context.typography.fontsUsed,
        layerCount: result.context.typography.layers?.all?.length || 0,
      } : null,
      color_grade: result.context.colorGrade ? {
        applied: result.context.colorGrade.applied,
        decisions: result.context.colorGrade.decisions,
      } : null,
      quality_warnings: result.context._qualityWarnings?.length > 0
        ? result.context._qualityWarnings
        : undefined,
    });
  } catch (error) {
    console.error("[Generate] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate ad" },
      { status: 500 }
    );
  }
}

/**
 * Fetch complete brand kit with all related data
 */
async function fetchBrandKit(brandingId, userId, supabase) {
  // Step 1: Get business profile for user (branding links via business_id, not user_id)
  const { data: businessProfile, error: profileError } = await supabase
    .from("business_profiles")
    .select("id, business_name, industry, source_url")
    .eq("user_id", userId)
    .single();

  if (profileError || !businessProfile) {
    console.error("[Generate] Business profile fetch error:", profileError?.message);
    return null;
  }

  // Step 2: Fetch branding using business_id
  const { data: branding, error: brandingError } = await supabase
    .from("branding")
    .select("*")
    .eq("id", brandingId)
    .eq("business_id", businessProfile.id)
    .single();

  if (brandingError || !branding) {
    console.error("[Generate] Branding fetch error:", brandingError?.message);
    return null;
  }

  // Fetch assets using user_id (assets table uses user_id, not business_id)
  const { data: assets, error: assetsError } = await supabase
    .from("assets")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (assetsError) {
    console.warn("[Generate] Assets fetch failed:", assetsError.message);
  }

  // Generate signed URLs for each asset (required for pipeline to fetch images)
  let assetsWithUrls = [];
  if (assets && assets.length > 0) {
    assetsWithUrls = await Promise.all(
      assets.map(async (asset) => {
        const { data: signedUrlData } = await supabase.storage
          .from("assets")
          .createSignedUrl(asset.storage_path, 3600); // 1 hour (sufficient for pipeline)

        return {
          ...asset,
          public_url: signedUrlData?.signedUrl || null,
        };
      })
    );
    console.log(`[Generate] Generated signed URLs for ${assetsWithUrls.length} assets`);
  }

  // Get logo asset
  const logoAsset = assetsWithUrls.find((a) => a.is_logo || a.asset_category === "logo");

  // Build complete brand kit (merge data from business_profiles and branding)
  const brandKit = {
    id: branding.id,
    business_name: branding.business_name || businessProfile.business_name,
    business_type: branding.business_type,
    industry: branding.industry || businessProfile.industry,
    tagline: branding.tagline,
    value_proposition: branding.value_proposition,
    website_url: businessProfile.source_url,

    // Colors
    colors: branding.colors || [],

    // Voice
    voice: branding.voice || {},

    // Enhanced fields
    visual_profile: branding.visual_profile || {},
    ad_guidance: branding.ad_guidance || {},
    scraped_pages: branding.scraped_pages || [],

    // Assets (with signed URLs)
    assets: assetsWithUrls,
    logo_url: logoAsset?.public_url || branding.homepage_screenshot_url || null,
    has_product_images: assetsWithUrls.some((a) =>
      a.asset_category === "product" || a.asset_category === "lifestyle" || a.asset_category === "hero"
    ),
    photography_style: assets?.find((a) => a.metadata?.photography_style)?.metadata?.photography_style || null,
  };

  return brandKit;
}
