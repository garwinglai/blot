/**
 * Meta detailed-targeting interest search.
 * GET /api/meta/interest-search?q=yoga — typeahead options for the ad-set
 * detailed-targeting picker. Read-only; returns [] for a blank query.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { searchAdInterests } from "@/services/meta/targeting/searchInterests";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    if (!q) return NextResponse.json({ interests: [] });

    const { integration, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const interests = await searchAdInterests(integration.access_token, q);
    return NextResponse.json({ interests });
  } catch (err) {
    console.error("[interest-search] error:", err);
    return NextResponse.json({ error: "Interest search failed" }, { status: 500 });
  }
}
