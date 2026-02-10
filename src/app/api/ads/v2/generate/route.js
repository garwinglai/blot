/**
 * V2 Creative Generation API
 *
 * POST /api/ads/v2/generate
 *
 * Generates ad creatives using the template-first pipeline.
 * No AI image generation — only LLM for planning + Sharp for compositing.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { generateCreatives } from "@/lib/ads/pipeline/v2";

export const maxDuration = 120; // 2 min for batch generation

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const {
      branding_id,
      product_image_url,
      logo_url,
      angles = ["benefit"],
      num_per_angle = 1,
      format = "square",
      product_description,
    } = body;

    // Validate
    if (!branding_id) {
      return NextResponse.json({ error: "branding_id is required" }, { status: 400 });
    }

    const validFormats = ["square", "landscape", "portrait", "story"];
    if (!validFormats.includes(format)) {
      return NextResponse.json(
        { error: `format must be one of: ${validFormats.join(", ")}` },
        { status: 400 }
      );
    }

    const validAngles = [
      "benefit", "promo", "social_proof", "curiosity",
      "lifestyle", "comparison", "authority", "stat_driven",
    ];
    const filteredAngles = angles.filter((a) => validAngles.includes(a));
    if (filteredAngles.length === 0) {
      return NextResponse.json(
        { error: `At least one valid angle required: ${validAngles.join(", ")}` },
        { status: 400 }
      );
    }

    // Cap to reasonable limits
    const cappedNum = Math.min(Math.max(1, num_per_angle), 3);
    const cappedAngles = filteredAngles.slice(0, 5);

    console.log(
      `[V2 API] Generate: branding=${branding_id}, angles=${cappedAngles.join(",")}, ` +
      `num=${cappedNum}, format=${format}`
    );

    const start = Date.now();

    const result = await generateCreatives(
      {
        brandingId: branding_id,
        productImageUrl: product_image_url,
        logoUrl: logo_url,
        angles: cappedAngles,
        numPerAngle: cappedNum,
        format,
        productDescription: product_description,
      },
      supabase,
      user.id
    );

    const elapsed = Date.now() - start;
    console.log(`[V2 API] Done in ${elapsed}ms — ${result.creatives.length} creatives`);

    return NextResponse.json({
      success: true,
      duration_ms: elapsed,
      creatives: result.creatives,
      errors: result.errors,
    });
  } catch (err) {
    console.error("[V2 API] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to generate creatives" },
      { status: 500 }
    );
  }
}
