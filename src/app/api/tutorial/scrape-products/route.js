/**
 * POST /api/tutorial/scrape-products — read up to ten products off the owner's
 * own site and put them in the Products panel.
 *
 * The welcome tutorial's first action. The owner presses one button and keeps
 * talking to Blot while this runs, so the response matters less than the rows it
 * leaves behind: the panel is what they open at step 6, and the products are
 * what the draft campaign at the end is actually about.
 *
 * ⚠️ The meter scope is what makes the Firecrawl pages billable, and nothing
 * fails without it. scrapePage and scrapeMultiplePages both call
 * recordScrapeUsage, which debits against the ambient meter in
 * AsyncLocalStorage. With no scope open they find none, up to six page charges
 * silently vanish, and the response looks completely normal. Same trap the
 * landing-page analyze route documents.
 *
 * ⚠️ It refuses to run over a catalogue that already exists. Someone who
 * connected Shopify during onboarding arrives here with real products carrying
 * real costs and margins, and guessed rows scraped off the storefront beside
 * them would be a downgrade dressed as help.
 *
 * ⚠️ Two callers now, and the path still says "tutorial". The Products panel's
 * Add menu calls it too, passing `allow_existing` so the refusal above does not
 * answer a deliberate click with silence — that caller wants more products and
 * can see the ones it already has. The tutorial's own fetch is pinned to this
 * path, so the route was not renamed; the contract below is what matters, not
 * the name.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { pullSiteProducts } from "@/services/products/pullSiteProducts";

// ⚠️ Up to thirteen Firecrawl pages on the crawl branch, fetched concurrently
// (see scrapeMultiplePages), so the page charge scales with the product cap
// while the clock stays nearly flat. The storefront branch, which is what most
// stores answer on, is still one request either way.
export const maxDuration = 300;

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let allowExisting = false;
  try {
    allowExisting = (await request.json())?.allow_existing === true;
  } catch {
    // No body is the tutorial's call. Refusing over an empty body would break it.
  }

  const { status, body } = await pullSiteProducts({ supabase, user, allowExisting });
  return NextResponse.json(body, { status });
}
