/**
 * POST /api/tutorial/scrape-products — read up to three products off the
 * owner's own site and put them in the Products panel.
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
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { scrapeSiteProducts } from "@/services/products/scrapeSiteProducts";
import { saveImageToAssets } from "@/services/assets";

// Up to six Firecrawl pages back to back, on cold sites.
export const maxDuration = 300;

export async function POST() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const broke = await spendGate(user, supabase);
  if (broke) return broke;

  const { data: business } = await supabase
    .from("business_profiles")
    .select("source_url")
    .eq("user_id", user.id)
    .single();

  const siteUrl = business?.source_url || null;
  if (!siteUrl || isBlockedUrl(siteUrl)) {
    return NextResponse.json({ error: "no_site", count: 0 }, { status: 422 });
  }

  const { data: existing } = await supabase
    .from("products")
    .select("id")
    .eq("user_id", user.id)
    .limit(1);
  if (existing?.length) return NextResponse.json({ skipped: "already_have", count: 0 });

  let found = [];
  try {
    found = await runWithUsageMeter(
      { userId: user.id, supabase, action: "tutorial_product_scan" },
      () => scrapeSiteProducts(siteUrl),
    );
  } catch (err) {
    console.error("[tutorial] product scan failed:", err?.message);
    return NextResponse.json({ error: "scan_failed", count: 0 }, { status: 502 });
  }

  if (!found.length) return NextResponse.json({ count: 0 });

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
     */
    product_type: "physical_product",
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
   * The images, linked to the rows that were just written. Not awaited as a
   * group failure: a product with no picture is still a product, and the owner
   * can drop one on it. `allSettled` so one dead image URL cannot lose the other
   * two.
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
        category: "product",
        description: p.title,
        sourceUrl: p.imageUrl,
        productId: row.id,
        sortOrder: 0,
      });
    }),
  );

  return NextResponse.json({ count: inserted?.length || 0 });
}
