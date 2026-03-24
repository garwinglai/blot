/**
 * Platform Detection API
 * POST /api/onboarding/detect-platform
 *
 * Detects if a URL is a Shopify store and resolves the .myshopify.com domain.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { detectShopifyFromUrl } from "@/services/shopify/detectPlatform";

export async function POST(request) {
  const { error: authError } = await getAuthUser();
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  const body = await request.json();
  const { url } = body;

  if (!url || typeof url !== "string" || url.trim().length === 0) {
    return NextResponse.json({ error: "URL is required" }, { status: 400 });
  }

  try {
    const result = await detectShopifyFromUrl(url);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[Detect Platform] Error:", err);
    return NextResponse.json(
      { platform: null, shopDomain: null, canonicalUrl: url, needsManualInput: false, error: "Detection failed" },
    );
  }
}
