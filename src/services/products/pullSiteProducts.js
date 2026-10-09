/**
 * Read a few products off the owner's own site and put them in the Products
 * panel. The body of POST /api/tutorial/scrape-products, and of the pull that
 * starts on its own when an account is created from /start (see claimLead).
 *
 * Returns `{ status, body }`, the response the route sends. See the route for
 * the contract each caller relies on.
 *
 * ⚠️ The meter scope is what makes the Firecrawl pages billable, and nothing
 * fails without it. scrapePage and scrapeMultiplePages both call
 * recordScrapeUsage, which debits against the ambient meter in
 * AsyncLocalStorage. With no scope open they find none, up to six page charges
 * silently vanish, and the response looks completely normal.
 *
 * ⚠️ It refuses to run over a catalogue that already exists, unless the caller
 * passes `allowExisting` (the Products panel's Add menu). Someone who connected
 * Shopify during onboarding has real products with real costs and margins, and
 * guessed rows scraped off the storefront beside them would be a downgrade
 * dressed as help.
 */

import { spendGate } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { scrapeSiteProducts } from "@/services/products/scrapeSiteProducts";
import { scrapeSoftwareProduct } from "@/services/products/scrapeSoftwareProduct";
import { resolveBusinessType } from "@/lib/ads/business/businessType";
import { saveImageToAssets } from "@/services/assets";

/**
 * ⚠️ THE TUTORIAL PULLS THREE, THE PANEL PULLS UP TO TEN (owner call 2026-10-08).
 * The tutorial's products step asks for a margin and type on every product it
 * pulled before it moves on, so ten turned a one-minute step into a form. Three
 * is enough to build a first ad or campaign on, and the card already says "A few
 * products to start. Add the rest yourself." The Products panel's Add menu
 * (`allow_existing`) keeps scrapeSiteProducts' own cap.
 */
const TUTORIAL_PRODUCTS = 3;

export async function pullSiteProducts({ supabase, user, allowExisting = false }) {
  // Only the tutorial's pull records an outcome. See recordTutorialScan.
  const record = (outcome) => (allowExisting ? null : recordTutorialScan(supabase, user.id, outcome));

  const broke = await spendGate(user, supabase);
  if (broke) {
    await record("billing");
    return { status: broke.status, body: await broke.json().catch(() => ({ error: "billing" })) };
  }

  const { data: business } = await supabase
    .from("business_profiles")
    .select("source_url, business_name, business_description, industry")
    .eq("user_id", user.id)
    .single();

  const siteUrl = business?.source_url || null;
  if (!siteUrl || isBlockedUrl(siteUrl)) {
    await record("no_site");
    return { status: 422, body: { error: "no_site", count: 0 } };
  }

  /**
   * ⚠️ The Products panel calls this too. That caller arrives with a catalogue
   * already on screen, so the refusal below would answer every click with silence.
   *
   * `allow_existing` opens the door for it and nothing else: the tutorial still
   * passes nothing and still refuses, because someone who connected Shopify during
   * onboarding has real products with real costs and margins, and guessed rows
   * beside them are a downgrade dressed as help.
   */
  const { data: existing } = await supabase
    .from("products")
    .select("id, title")
    .eq("user_id", user.id);
  if (existing?.length && !allowExisting) {
    return { status: 200, body: { skipped: "already_have", count: 0 } };
  }

  /**
   * ⚠️ Software takes a different road. scrapeSiteProducts asks a storefront API
   * for a catalogue and then crawls for `/product/` links — a SaaS answers
   * neither, so this route would write nothing for one and the business would
   * reach the ad path with no product and no picture.
   *
   * The branch is taken on the business type rather than on an empty result,
   * because running the catalogue crawl first would spend up to three Firecrawl
   * pages to learn what the industry already says.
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
        if (!isSoftware) return scrapeSiteProducts(siteUrl, { limit: allowExisting ? undefined : TUTORIAL_PRODUCTS });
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
    await record("failed");
    return { status: 502, body: { error: "scan_failed", count: 0 } };
  }

  /**
   * ⚠️ The same title twice is the panel caller's footgun. Scraped ids are minted from
   * a timestamp, so nothing upserts and a second click would silently double the
   * catalogue. Titles are what the owner actually reads, so they are what dedupes.
   */
  const seenTitles = new Set(
    (existing || []).map((p) => String(p.title || "").trim().toLowerCase()).filter(Boolean),
  );
  const before = found.length;
  found = found.filter((p) => !seenTitles.has(String(p.title || "").trim().toLowerCase()));
  const duplicates = before - found.length;

  if (!found.length) {
    if (!duplicates) await record("empty");
    return { status: 200, body: { count: 0, duplicates } };
  }

  /**
   * ⚠️ `manual-` prefixed ids, because these are not Shopify rows. The column is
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
     * ⚠️ A default, not a reading, and it is the one field we can honestly
     * default. Everything reaching here came off a storefront with a catalogue,
     * prices and a checkout — Shopify's or WooCommerce's product feed, or a
     * JSON-LD Product node — which is physical commerce in the overwhelming
     * majority of cases. Getting it wrong costs one click in the Products panel.
     *
     * ⚠️ Not mapped from Shopify's own `product_type`. That column is free text
     * ("Shorts", "Snowboards"), not our four-value enum, and normalizeProductType
     * correctly discards it — so importing it would write a value every reader
     * then treats as null.
     *
     * Margin gets no such treatment: there is no defensible guess at what
     * somebody keeps after costs, and inventing one would put a fabricated
     * number under every break-even Blot reports.
     *
     * ⚠️ Software is the one case we know isn't physical. It reached here through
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
    // Recorded, or the step would wait out the full give-up time on a save that failed.
    await record("failed");
    return { status: 500, body: { error: "save_failed", count: 0 } };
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
         * ⚠️ "screenshot" is a real category value here, not a placeholder —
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

  return { status: 200, body: { count: inserted?.length || 0, duplicates } };
}

/**
 * Write how the tutorial's product pull ended onto its progress, so the products
 * step can read it after a reload. See serverProductScanFailure.
 *
 * ⚠️ Read-then-write on getting_started, the same as /api/tutorial's POST. Only
 * failures are recorded: a pull that worked shows up as products.
 *
 * Best effort. A failed write falls back to the time limit in
 * serverProductScanFailure, so it never fails the request.
 */
async function recordTutorialScan(supabase, userId, outcome) {
  try {
    const { data } = await supabase.from("user_profiles").select("getting_started").eq("user_id", userId).single();
    const gs = data?.getting_started || {};
    if (!gs.tutorial) return;
    const tutorial = { ...gs.tutorial, product_scan: { outcome, at: new Date().toISOString() } };
    await supabase.from("user_profiles").update({ getting_started: { ...gs, tutorial } }).eq("user_id", userId);
  } catch (err) {
    console.warn("[tutorial] could not record the product scan outcome:", err?.message);
  }
}
