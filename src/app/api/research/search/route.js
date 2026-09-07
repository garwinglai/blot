/**
 * GET /api/research/search — a page of competitor ads, by keyword or by advertiser.
 *
 *   ?query=X&country=US&cursor=Y&media_type=VIDEO&status=ALL   — keyword search
 *   ?pageId=N&country=US&cursor=Y&status=ALL                   — one advertiser
 *
 * Cursor pagination returns non-overlapping ads, so the panel can append without
 * re-showing what's already there.
 *
 * ⚠️ THE TWO MODES ARE DIFFERENT QUESTIONS AND THE ADVERTISER ONE IS OFTEN THE
 * RIGHT ONE. A keyword search answers "who is advertising on this phrase", and
 * the handful of ads it returns per advertiser are the ones that happened to
 * contain those words — not that brand's best work. Measured on Rhykin Pet Co:
 * the keyword search surfaced 3 ads; their library holds 833. So clicking a
 * brand name in the panel comes here with a pageId, not with their name as a
 * keyword — searching the NAME would return whoever else mentions them.
 *
 * ⚠️ media_type IS KEYWORD-ONLY. The advertiser endpoint has no media filter, so
 * a format narrowed there would be a filter the provider ignores while the panel
 * claims the grid was filtered. Advertiser pages always come back unfiltered and
 * the panel narrows them client-side.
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
import {
  searchAdLibrary, fetchAdvertiserAds, AD_STATUSES, MEDIA_TYPES,
} from "@/services/scrapeCreators/adLibrary";
import { rankCompetitorAds } from "@/lib/ads/research/rankCompetitorAds";
import { cachedFirstPage } from "@/lib/ads/research/searchCache";

export async function GET(request) {
  try {
    const { user, error: authError } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sp = request.nextUrl.searchParams;
    const query = sp.get("query");
    const pageId = sp.get("pageId");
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

    if (!query && !pageId) {
      return NextResponse.json({ error: "query or pageId required" }, { status: 400 });
    }

    // Pull the whole next page (one paid call) and rank it the same way the
    // chat tool does, so appended/re-rolled pages match the first.
    //
    // ⚠️ THE ADVERTISER ENDPOINT DEFAULTS TO EVERY COUNTRY, and that made the
    // numbers lie — measured on Allbirds: 0 active ads in the US, 30 worldwide.
    // Country is passed explicitly so a brand that has left this market reads as
    // having left it, which is exactly the finding worth having.
    const fetchPage = async () => {
      const { ads, cursor: nextCursor } = pageId
        ? await fetchAdvertiserAds({ pageId, country, cursor, status, limit: 50 })
        : await searchAdLibrary({ query, country, cursor, mediaType, status, limit: 50 });
      return { ads: rankCompetitorAds(ads, 50), cursor: nextCursor };
    };

    /**
     * ⚠️ A FIRST PAGE IS CACHED, BECAUSE THE PANEL SEARCHES ON ARRIVAL NOW. The
     * tab fires a search the moment it opens and this route is unmetered, so
     * without a cache in front of it every open of the Creatives panel is a ~7s
     * provider call we pay for. An Ad Library search carries no per-user data,
     * which is what makes one owner's page safe to serve to the next — see
     * lib/ads/research/searchCache.js.
     *
     * ⚠️ PAGING IS NEVER CACHED. A cursor is a position in a live result set, so
     * a stale one appends ads that overlap or skip what is already on screen.
     */
    const started = Date.now();
    const subject = pageId ? `page:${pageId}` : query;
    const payload = cursor ? await fetchPage() : await cachedFirstPage(
      // The advertiser mode has no media filter, so pinning it at ALL keeps one
      // cache entry per advertiser instead of one per format the panel happens
      // to be showing — the format is applied client-side either way.
      { query: subject, country, mediaType: pageId ? "ALL" : mediaType, status },
      fetchPage,
    );

    /**
     * ⚠️ THE ONLY WAY ANYONE KNOWS WHETHER THE CACHE IS WORKING. A hit and a miss
     * return byte-identical JSON, so without a duration in the log "the panel
     * feels slow" can never be told apart from "the panel called the provider" —
     * which is the difference between a fixable problem and Meta's own latency.
     * Sub-100ms is a cache read; seconds is a live call.
     */
    const ms = Date.now() - started;
    console.log(`[research/search] "${subject}" ${country}/${pageId ? "ALL" : mediaType}/${status} ${cursor ? "page" : "first"} → ${payload.ads.length} ads in ${ms}ms`);

    return NextResponse.json(payload);
  } catch (err) {
    console.error("[research/search] error:", err?.message);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
