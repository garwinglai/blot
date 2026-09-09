/**
 * POST /api/tutorial/scrape-products — read up to ten products off the owner's
 * own site and put them in the Products panel.
 *
 * The welcome tutorial's first action. The owner presses one button and keeps
 * talking to Blot while this runs, so the response matters less than the rows it
 * leaves behind: the panel is what they open at step 6, and the products are
 * what the draft campaign at the end is actually about.
 *
 * ⚠️ THE METER SCOPE IS WHAT MAKES THE FIRECRAWL PAGES BILLABLE, and nothing
 * fails without it. scrapePage and scrapeMultiplePages both call
 * recordScrapeUsage, which debits against the AMBIENT meter in
 * AsyncLocalStorage. With no scope open they find none, up to six page charges
 * silently vanish, and the response looks completely normal. Same trap the
 * landing-page analyze route documents.
 *
 * ⚠️ IT REFUSES TO RUN OVER A CATALOGUE THAT ALREADY EXISTS. Someone who
 * connected Shopify during onboarding arrives here with real products carrying
 * real costs and margins, and guessed rows scraped off the storefront beside
 * them would be a downgrade dressed as help.
 *
 * ⚠️ TWO CALLERS NOW, AND THE PATH STILL SAYS "tutorial". The Products panel's Add
 * menu calls it as well since 2026-09-09, passing `allow_existing` so the refusal
 * above does not answer a deliberate click with silence — that caller wants more
 * products and can see the ones it already has. It was not renamed because the
 * tutorial's own fetch is pinned to this path; the name is history, the contract
 * below is the truth.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { scrapeSiteProducts } from "@/services/products/scrapeSiteProducts";
import { scrapeSoftwareProduct } from "@/services/products/scrapeSoftwareProduct";
import { resolveBusinessType } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { saveImageToAssets } from "@/services/assets";

// ⚠️ UP TO THIRTEEN FIRECRAWL PAGES ON THE CRAWL BRANCH, and they are fetched
// CONCURRENTLY (see scrapeMultiplePages), so raising the product cap from three to
// ten moved the page charge and barely moved the clock. The storefront branch,
// which is what most stores answer on, is still one request either way.
export const maxDuration = 300;

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const broke = await spendGate(user, supabase);
  if (broke) return broke;

  const { data: business } = await supabase
    .from("business_profiles")
    .select("source_url, business_name, business_description, industry")
    .eq("user_id", user.id)
    .single();

  const siteUrl = business?.source_url || null;
  if (!siteUrl || isBlockedUrl(siteUrl)) {
    return NextResponse.json({ error: "no_site", count: 0 }, { status: 422 });
  }

  /**
   * ⚠️ THE PRODUCTS PANEL CALLS THIS TOO NOW — 2026-09-09, when the Add menu's Shopify
   * option became a Scrape option. That caller arrives with a catalogue already on
   * screen, so the refusal below would answer every click with silence.
   *
   * `allow_existing` opens the door for it and nothing else: the tutorial still passes
   * nothing and still refuses, because someone who connected Shopify during onboarding
   * has real products with real costs and margins, and guessed rows beside them are a
   * downgrade dressed as help.
   */
  let allowExisting = false;
  try {
    allowExisting = (await request.json())?.allow_existing === true;
  } catch {
    // No body is the tutorial's call. Refusing over an empty body would break it.
  }

  const { data: existing } = await supabase
    .from("products")
    .select("id, title")
    .eq("user_id", user.id);
  if (existing?.length && !allowExisting) {
    return NextResponse.json({ skipped: "already_have", count: 0 });
  }

  /**
   * ⚠️ SOFTWARE TAKES A DIFFERENT ROAD, AND USED TO TAKE NONE. scrapeSiteProducts asks a
   * storefront API for a catalogue and then crawls for `/product/` links — a SaaS answers
   * neither, so this route wrote nothing for one and the business reached the ad path with
   * no product and no picture. That is why every interface in a SaaS ad was invented.
   *
   * The branch is taken on the business type rather than on an empty result, because
   * running the catalogue crawl first would spend up to three Firecrawl pages to learn what
   * the industry already says.
   */
  const isSoftware = ["saas", "app"].includes(
    resolveBusinessType({
      industry: business?.industry,
      description: business?.business_description,
    }),
  );

  let found = [];
  try {
    found = await runWithUsageMeter(
      { userId: user.id, supabase, action: "tutorial_product_scan" },
      async () => {
        if (!isSoftware) return scrapeSiteProducts(siteUrl);
        const one = await scrapeSoftwareProduct(siteUrl, {
          businessName: business?.business_name,
          industry: business?.industry,
          description: business?.business_description,
        });
        return one ? [one] : [];
      },
    );
  } catch (err) {
    console.error("[tutorial] product scan failed:", err?.message);
    return NextResponse.json({ error: "scan_failed", count: 0 }, { status: 502 });
  }

  /**
   * ⚠️ THE SAME TITLE TWICE IS THE PANEL CALLER'S FOOTGUN. Scraped ids are minted from
   * a timestamp, so nothing upserts and a second click would silently double the
   * catalogue. Titles are what the owner actually reads, so they are what dedupes.
   */
  const seenTitles = new Set(
    (existing || []).map((p) => String(p.title || "").trim().toLowerCase()).filter(Boolean),
  );
  const before = found.length;
  found = found.filter((p) => !seenTitles.has(String(p.title || "").trim().toLowerCase()));
  const duplicates = before - found.length;

  if (!found.length) return NextResponse.json({ count: 0, duplicates });

  /**
   * ⚠️ `manual-` PREFIXED IDS, BECAUSE THESE ARE NOT SHOPIFY ROWS. The column is
   * `shopify_product_id` and it is the upsert key for the real Shopify import.
   * Scraped rows must never collide with it, or reconnecting Shopify later would
   * overwrite a guess onto a real product. Same convention the manual
   * add-product route uses.
   */
  const rows = found.map((p, i) => ({
    user_id: user.id,
    shopify_product_id: `manual-scan-${Date.now()}-${i}`,
    title: p.title,
    description: p.description,
    product_url: p.url,
    price_cents: p.priceCents ?? 0,
    margin_percent: 0,
    /**
     * ⚠️ A DEFAULT, NOT A READING, AND IT IS THE ONE FIELD WE CAN HONESTLY
     * DEFAULT. Everything reaching here came off a storefront with a catalogue,
     * prices and a checkout — Shopify's or WooCommerce's product feed, or a
     * JSON-LD Product node — which is physical commerce in the overwhelming
     * majority of cases. Getting it wrong costs one click in the Products panel.
     *
     * ⚠️ NOT MAPPED FROM SHOPIFY'S OWN `product_type`. That column is free text
     * ("Shorts", "Snowboards"), not our four-value enum, and normalizeProductType
     * correctly discards it — so importing it would write a value every reader
     * then treats as null.
     *
     * Margin gets no such treatment: there is no defensible guess at what
     * somebody keeps after costs, and inventing one would put a fabricated
     * number under every break-even Blot reports.
     *
     * ⚠️ SOFTWARE IS THE ONE CASE WE KNOW ISN'T PHYSICAL. It reached here through
     * the software branch above, so the reasoning that makes "physical_product"
     * honest for a storefront row is exactly what rules it out here.
     * "subscription" is the right default of the four: it selects the signup
     * funnel, which is the funnel a SaaS sells through, and detectIndustryProductConflict
     * accepts it for a saas business model. A one-time purchase is one click to fix.
     */
    product_type: isSoftware ? "subscription" : "physical_product",
    selected_for_import: true,
  }));

  const { data: inserted, error: insertError } = await supabase
    .from("products")
    .insert(rows)
    .select("id, title");

  if (insertError) {
    console.error("[tutorial] product insert failed:", insertError.message);
    return NextResponse.json({ error: "save_failed", count: 0 }, { status: 500 });
  }

  /**
   * The images, linked to the rows that were just written — `productId` here is
   * what makes them reachable later, because resolveProductImages finds a product's
   * photo by `assets.product_id` and nothing else. A scraped image saved without it
   * is library decoration the ad path can never see.
   *
   * Not awaited as a group failure: a product with no picture is still a product,
   * and the owner can drop one on it. `allSettled` so one dead image URL cannot lose
   * the other nine.
   */
  await Promise.allSettled(
    found.map((p, i) => {
      const row = inserted?.[i];
      if (!p.imageUrl || !row) return Promise.resolve(null);
      return saveImageToAssets({
        imageUrl: p.imageUrl,
        fileName: `Product_${p.title.replace(/[^a-zA-Z0-9\s-]/g, "").replace(/\s+/g, "_").slice(0, 40)}`,
        userId: user.id,
        supabase,
        /**
         * ⚠️ "screenshot" HAD NEVER BEEN WRITTEN ONCE before this. The column has
         * carried the value since the classifier was built, and across the whole
         * database it sat at zero against 198 "lifestyle" — so nothing downstream
         * had a reason to read it. It is written truthfully here, and
         * productAssets.js is what makes it count as a product picture.
         */
        category: isSoftware ? "screenshot" : "product",
        description: p.title,
        sourceUrl: p.imageUrl,
        productId: row.id,
        sortOrder: 0,
      });
    }),
  );

  return NextResponse.json({ count: inserted?.length || 0, duplicates });
}
