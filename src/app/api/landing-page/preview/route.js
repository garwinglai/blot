/**
 * Landing-page preview
 * POST /api/landing-page/preview — { itemId } → the page behind a ledger finding, as stacked
 * screenshot sections the owner can look at without leaving Blot.
 *
 * Takes a LEDGER ITEM ID, never a URL. The page Blot audited is already recorded on the row
 * (signal_data.page_url), so resolving it server-side means (a) the URL is one Blot itself wrote
 * from the owner's own campaign, and (b) this route can't be used as a general scraping proxy by
 * an authenticated user. The SSRF guard is a second line behind that, not the only one.
 *
 * The page is scraped LIVE rather than replayed from the analysis. That's deliberate: the owner
 * opens this when they are about to go fix the page, so the honest thing to show is how it looks
 * right now — including a fix they already made. `scrapeLandingPage` memoizes per URL, so opening
 * the same page from several findings costs one fetch.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { scrapeLandingPage, isWebUrl, normalizeWebUrl } from "@/services/analysis/onDemand/landingPage";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Two addresses, one rule: the caller names something they OWN and the URL is resolved from
    // it server-side. A ledger item (an analysis finding) or a plan (a pre-launch finding).
    // Never a URL from the client, which would make this a scraping proxy for any logged-in user.
    const { itemId, planId } = await request.json();
    if (!itemId && !planId) return NextResponse.json({ error: "Missing itemId or planId" }, { status: 400 });

    let pageUrl = null;
    if (itemId) {
      const { data: row } = await supabase
        .from("analysis_ledger").select("signal_data")
        .eq("id", itemId).eq("user_id", user.id).maybeSingle();
      if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
      pageUrl = row.signal_data?.page_url || null;
    } else {
      const { data: plan } = await supabase
        .from("campaign_plans").select("plan_data")
        .eq("id", planId).eq("user_id", user.id).maybeSingle();
      if (!plan) return NextResponse.json({ error: "Not found" }, { status: 404 });
      pageUrl = plan.plan_data?.destination_check?.url || null;
    }

    const url = normalizeWebUrl(pageUrl || "");
    if (!isWebUrl(url) || isBlockedUrl(url)) {
      return NextResponse.json({ error: "This finding has no page Blot can open." }, { status: 400 });
    }

    let scraped;
    try {
      scraped = await scrapeLandingPage(url);
    } catch (err) {
      console.warn("[landing-page/preview] scrape failed:", String(url).slice(0, 80), err.message);
      return NextResponse.json(
        { error: "Blot couldn't open that page just now. It may be down, or it may block automated visits." },
        { status: 502 },
      );
    }
    if (!scraped?.tiles?.length) {
      return NextResponse.json({ error: "That page returned no screenshot to show." }, { status: 502 });
    }

    // Sections are equal-height slices of ONE full-page screenshot, so stacking them in order
    // renders the page continuously. Base64 keeps this to a single response with no storage and
    // nothing to clean up; the payload only moves on an explicit click.
    return NextResponse.json({
      url,
      sections: scraped.tiles.map((t) => `data:image/jpeg;base64,${Buffer.from(t).toString("base64")}`),
      truncated: !!scraped.tiles_truncated,
    });
  } catch (err) {
    console.error("[landing-page/preview] error:", err);
    return NextResponse.json({ error: "Failed to load the page preview" }, { status: 500 });
  }
}
