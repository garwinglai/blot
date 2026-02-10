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
import { buildBrandKitFromBrandingId } from "@/lib/brand";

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

    // Fetch brand kit with all related data (uses unified brand module)
    const brandKit = await buildBrandKitFromBrandingId(supabase, branding_id, user.id);

    if (!brandKit) {
      return NextResponse.json(
        { error: "Brand kit not found or access denied" },
        { status: 404 }
      );
    }

    console.log(`[Generate] Brand: ${brandKit.business_name}, Assets: ${brandKit.assets?.length || 0}`);

    // Run the pipeline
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

    // Return result
    return NextResponse.json({
      success: true,
      ad_id: result.id,
      status: result.status,
      duration_ms: result.duration_ms,
      // Include key outputs for client
      analysis: result.context.analysis,
      creative_direction: result.context.creativeDirection,
      layout: result.context.layout,
      copy: result.context.copy,
      hero: result.context.hero,
      // Phase 3: Visual generation
      background: result.context.background,
      elements: result.context.elements,
      composite: result.context.composite ? {
        layerCount: result.context.composite.layerCount,
        width: result.context.composite.width,
        height: result.context.composite.height,
        // Note: buffer not included in response (too large)
      } : null,
      quality_scores: result.context.qualityScores,
      // Phase 4: Typography
      typography: result.context.typography ? {
        techniques: result.context.typography.techniques,
        fontsUsed: result.context.typography.fontsUsed,
        layerCount: result.context.typography.layers?.all?.length || 0,
        // Note: buffers not included in response
      } : null,
      // Phase 5: Color Grading
      color_grade: result.context.colorGrade ? {
        applied: result.context.colorGrade.applied,
        decisions: result.context.colorGrade.decisions,
      } : null,
      // ENH-10: Include quality warnings if any quality checks failed after retries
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

// fetchBrandKit is now handled by buildBrandKitFromBrandingId from @/lib/brand
