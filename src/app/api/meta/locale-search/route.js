/**
 * Meta ad-locale (language) search.
 * GET /api/meta/locale-search?q=english — typeahead options for the ad-set
 * Languages picker. Read-only; returns [] for a blank query.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { searchAdLocales } from "@/services/meta/targeting/searchLocales";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    if (!q) return NextResponse.json({ locales: [] });

    const { integration, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const locales = await searchAdLocales(integration.access_token, q);
    return NextResponse.json({ locales });
  } catch (err) {
    console.error("[locale-search] error:", err);
    return NextResponse.json({ error: "Language search failed" }, { status: 500 });
  }
}
