/**
 * Pixel Event Stats
 * POST /api/integrations/meta/pixel-stats
 *
 * Fetches ad-attributed event counts and CPA data for the connected ad account.
 * Used by the intake pixel step to inform budget recommendations.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { getPixelEventStats } from "@/services/meta/pixelStats";

export async function POST(request) {
  try {
    const { integration, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const stats = await getPixelEventStats(integration.access_token, integration.ad_account_id);

    if (!stats) {
      return NextResponse.json({ error: "Failed to fetch pixel stats" }, { status: 500 });
    }

    return NextResponse.json({ stats });
  } catch (err) {
    console.error("[Pixel Stats Route] Unexpected error:", err);
    return NextResponse.json({ error: "Failed to fetch pixel stats" }, { status: 500 });
  }
}
