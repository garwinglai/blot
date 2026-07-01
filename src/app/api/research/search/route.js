/**
 * GET /api/research/search?query=X&country=US&cursor=Y
 *
 * Powers the Research panel's "Find more" — fetches the next full page of
 * competitor ads for a keyword. Cursor pagination returns non-overlapping ads,
 * so the panel can append without re-showing what's already there.
 *
 * Returns { ads, cursor } — ranked longest-running first, spread across brands.
 * Auth-gated (uses the server-side ScrapeCreators key).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { searchAdLibrary } from "@/services/scrapeCreators/adLibrary";
import { rankCompetitorAds } from "@/lib/ads/research/rankCompetitorAds";

export async function GET(request) {
  try {
    const { user, error: authError } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sp = request.nextUrl.searchParams;
    const query = sp.get("query");
    const country = (sp.get("country") || "US").toUpperCase();
    const cursor = sp.get("cursor") || null;

    if (!query) {
      return NextResponse.json({ error: "query required" }, { status: 400 });
    }

    // Pull the whole next page (one paid call) and rank it the same way the
    // chat tool does, so appended/re-rolled pages match the first.
    const { ads, cursor: nextCursor } = await searchAdLibrary({ query, country, cursor, limit: 50 });
    return NextResponse.json({ ads: rankCompetitorAds(ads, 50), cursor: nextCursor });
  } catch (err) {
    console.error("[research/search] error:", err?.message);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
