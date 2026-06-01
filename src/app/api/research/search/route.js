/**
 * GET /api/research/search?query=X&country=US&cursor=Y
 *
 * Powers the Research panel's "Find 10 more" — fetches the next page of
 * competitor ads for a keyword. Cursor pagination returns non-overlapping ads,
 * so the panel can append without re-showing what's already there.
 *
 * Returns { ads, cursor }. Auth-gated (uses the server-side ScrapeCreators key).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { searchAdLibrary } from "@/services/scrapeCreators/adLibrary";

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

    const { ads, cursor: nextCursor } = await searchAdLibrary({ query, country, cursor, limit: 30 });
    return NextResponse.json({ ads, cursor: nextCursor });
  } catch (err) {
    console.error("[research/search] error:", err?.message);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
