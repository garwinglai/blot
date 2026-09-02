/**
 * GET /api/research/search?query=X&country=US&cursor=Y&media_type=VIDEO&status=ALL
 *
 * Powers the Research panel's "Load more" — fetches the next full page of
 * competitor ads for a keyword. Cursor pagination returns non-overlapping ads,
 * so the panel can append without re-showing what's already there.
 *
 * media_type pages a DIFFERENT result set, so its cursor is not interchangeable
 * with the unfiltered one. The panel keeps a cursor per media type and sends the
 * matching pair; a first page under a new filter simply arrives with no cursor.
 *
 * Returns { ads, cursor } — the provider's own order with duplicate creatives
 * collapsed. Auth-gated (uses the server-side ScrapeCreators key).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { searchAdLibrary, AD_STATUSES, MEDIA_TYPES } from "@/services/scrapeCreators/adLibrary";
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
    // ⚠️ VALIDATED AGAINST OUR OWN LISTS, NOT FORWARDED. These land in a
    // provider query string, and a value Meta does not know is a search that
    // quietly ignores the filter rather than one that fails — the owner sees a
    // full grid and believes it was filtered.
    const rawMedia = (sp.get("media_type") || "ALL").toUpperCase();
    const mediaType = MEDIA_TYPES.includes(rawMedia) ? rawMedia : "ALL";
    const rawStatus = (sp.get("status") || "ACTIVE").toUpperCase();
    const status = AD_STATUSES.includes(rawStatus) ? rawStatus : "ACTIVE";

    if (!query) {
      return NextResponse.json({ error: "query required" }, { status: 400 });
    }

    // Pull the whole next page (one paid call) and rank it the same way the
    // chat tool does, so appended/re-rolled pages match the first.
    const { ads, cursor: nextCursor } = await searchAdLibrary({
      query, country, cursor, mediaType, status, limit: 50,
    });
    return NextResponse.json({ ads: rankCompetitorAds(ads, 50), cursor: nextCursor });
  } catch (err) {
    console.error("[research/search] error:", err?.message);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
