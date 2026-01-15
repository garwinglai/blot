import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { generateAdCopy } from "@/lib/ai/adCopy";

/**
 * POST /api/ads/generate-copy
 * Generate ad copy (headline, subhead, CTA) and select layout using Claude
 */
export async function POST(request) {
  try {
    const { error } = await getAuthUser();
    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    const body = await request.json();
    const { brandContext, adContext, format = "square" } = body;

    if (!adContext || typeof adContext !== "string" || adContext.trim().length === 0) {
      return NextResponse.json(
        { error: "adContext is required - describe what you're promoting" },
        { status: 400 }
      );
    }

    console.log("[generate-copy] Generating ad copy for:", adContext.slice(0, 50));

    const result = await generateAdCopy({
      brandContext: brandContext || {},
      adContext: adContext.trim(),
      format,
    });

    console.log("[generate-copy] Generated:", {
      headline: result.headline,
      layout: result.layout,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("[generate-copy] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate ad copy" },
      { status: 500 }
    );
  }
}
