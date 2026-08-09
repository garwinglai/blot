/**
 * Landing-page preview
 * POST /api/landing-page/preview — { itemId | planId | pass } → the page behind a recommendation,
 * as ONE continuous image per viewport (phone and desktop) the owner can scroll without leaving
 * Blot.
 *
 * Never takes a URL. The caller names something that PROVES the page is one Blot opened for them:
 * a ledger item or plan they own (URL resolved from the row), or a pass this server signed. So
 * (a) every URL scraped here is one Blot itself chose from the owner's own work, and (b) this
 * route can't be used as a general scraping proxy by an authenticated user. The SSRF guard is a
 * second line behind that, not the only one.
 *
 * The page is scraped LIVE rather than replayed from the analysis. That's deliberate: the owner
 * opens this when they are about to go fix the page, so the honest thing to show is how it looks
 * right now — including a fix they already made. `scrapeLandingPage` memoizes per URL, so opening
 * the same page from several findings costs one fetch.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { outOfCreditsResponse } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { scrapeLandingPage, isWebUrl, normalizeWebUrl } from "@/services/analysis/onDemand/landingPage";
import { verifyPagePass } from "@/services/analysis/onDemand/pagePass";
import { renderFullPage } from "@/services/analysis/onDemand/imageBytes";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // This route was the one Firecrawl spender with nothing behind it: no LLM call,
    // so no token debit, and no credit gate — meaning a user at zero credits could
    // still make us fetch pages. Every OTHER scrape path is braked by the metered
    // LLM read that follows it; this one only renders an image for a human. Gate it
    // like any other endpoint that spends provider money.
    const broke = await outOfCreditsResponse(user.id, supabase);
    if (broke) return broke;

    // Three addresses, one rule: the caller proves the page is one Blot opened FOR THEM, and the
    // URL is resolved server-side. A ledger item (an analysis finding), a plan (a pre-launch
    // finding), or a signed pass (a page Blot read in chat, where no owned row exists yet — the
    // assistant message is still persisting in the background when the card first renders).
    // Never a bare URL from the client, which would make this a scraping proxy for any logged-in
    // user. A pass is not a bare URL: it is a URL this server signed for this user id.
    const { itemId, planId, pass } = await request.json();
    if (!itemId && !planId && !pass) {
      return NextResponse.json({ error: "Missing itemId, planId or pass" }, { status: 400 });
    }

    let pageUrl = null;
    if (pass) {
      pageUrl = verifyPagePass(pass, user.id);
      if (!pageUrl) {
        return NextResponse.json(
          { error: "That link to your page has expired. Ask Blot to look at the page again." },
          { status: 403 },
        );
      }
    } else if (itemId) {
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
      // A meter scope, because this route sits outside any chat turn or analyzer
      // run — without it recordScrapeUsage inside scrapeLandingPage has no user to
      // bill and silently no-ops, which is the exact hole this route used to be.
      scraped = await runWithUsageMeter(
        { userId: user.id, supabase, action: "scrape" },
        () => scrapeLandingPage(url),
      );
    } catch (err) {
      console.warn("[landing-page/preview] scrape failed:", String(url).slice(0, 80), err.message);
      return NextResponse.json(
        { error: "Blot couldn't open that page just now. It may be down, or it may block automated visits." },
        { status: 502 },
      );
    }
    // ONE continuous image per viewport, not the model's tiles. The owner is scrolling their own
    // page, so seams between stitched screenshots read as breakage; and their page runs past the
    // handful of sections the model reads, which as a viewer just looks truncated.
    // `sectionHeight` is what lets the client turn a recommendation's section number back into a
    // scroll position, and it differs per device — a phone screen is tall, a desktop screen wide.
    const captured = Object.entries(scraped?.viewports || {}).filter(([, v]) => v?.screenshot_url);
    const rendered = await Promise.all(
      captured.map(async ([key, v]) => [key, await renderFullPage(v.screenshot_url, key)]),
    );
    const views = {};
    for (const [key, page] of rendered) {
      if (!page) continue;
      // Base64 keeps this to a single response with no storage and nothing to clean up; the
      // payload only moves on an explicit click.
      views[key] = {
        src: `data:image/jpeg;base64,${Buffer.from(page.data).toString("base64")}`,
        width: page.width,
        height: page.height,
        sectionHeight: page.sectionHeight,
        truncated: page.truncated,
      };
    }
    if (!Object.keys(views).length) {
      return NextResponse.json({ error: "That page returned no screenshot to show." }, { status: 502 });
    }

    return NextResponse.json({ url, views });
  } catch (err) {
    console.error("[landing-page/preview] error:", err);
    return NextResponse.json({ error: "Failed to load the page preview" }, { status: 500 });
  }
}
