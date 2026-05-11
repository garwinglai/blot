/**
 * Shopify Hydration API
 * POST /api/onboarding/shopify-hydrate
 *
 * Fetches products, revenue, and traffic from Shopify API in parallel.
 * Streams progress as NDJSON. Saves results to products + business_profiles.
 */

import { getIntegration } from "@/lib/utils/getIntegration";
import { createShopifyClient } from "@/services/integrations/shopify";
import { fetchProducts } from "@/services/shopify/products";
import { fetchRevenueOverview, fetchOrdersWithLineItems } from "@/services/shopify/revenue";
import { aovFromOrders } from "@/services/shopify/aovFromOrders";
import { isMetaAttributedOrder } from "@/lib/utils/isMetaAttributedOrder";
import { resolveAovCascade } from "@/lib/db/aovCascade";
import { getTrafficOverview, getTrafficSources } from "@/services/shopify/analytics";
import { saveImageToAssets } from "@/services/assets";
import { upsertBusinessEconomics } from "@/lib/db/businessEconomics";
import { syncProductBasketAovs } from "@/services/shopify/syncProductBasketAovs";

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const mode = body.mode || "onboarding";

  const { user, integration, supabase, error: intError, status } = await getIntegration("shopify");

  if (intError) {
    return Response.json({ error: intError }, { status });
  }

  const shop = integration.metadata?.shop_domain;
  const token = integration.access_token;
  const currency = integration.metadata?.currency || "USD";

  if (!shop || !token) {
    return Response.json({ error: "Invalid Shopify credentials" }, { status: 400 });
  }

  // Get or create business_profiles row (create if missing to avoid race with brand import)
  let { data: bp } = await supabase
    .from("business_profiles")
    .select("id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!bp) {
    const { data: newBp, error: insertError } = await supabase
      .from("business_profiles")
      .insert({ user_id: user.id })
      .select("id")
      .single();
    if (insertError?.code === "23505") {
      // Unique constraint — brand import created it first; re-fetch
      const { data: refetched } = await supabase
        .from("business_profiles")
        .select("id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      bp = refetched;
    } else {
      bp = newBp;
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };

      const results = { products: null, revenue: null, traffic: null, brand: null, basketAov: null };

      try {
        // Five parallel fetches — each independent via allSettled.
        //
        // basketAov is meaningful for SETTINGS re-sync (existing products in
        // DB get their products.aov_cents refreshed from real basket totals).
        // For first-time ONBOARDING, products aren't in DB yet at this point
        // (they're inserted later by /api/onboarding/select-products), so
        // syncProductBasketAovs returns updated:0 — non-issue, the same
        // helper runs again from select-products to catch onboarding's case.
        //
        // The line-item fetch here is INTENTIONALLY separate from the
        // revenue fetch above. fetchRevenueOverview pulls customer fields
        // for the recentOrders display but excludes line_items;
        // fetchOrdersWithLineItems is the inverse (line_items but no
        // customer to avoid PCD 403 errors). They're not 1:1 swappable
        // without UI regressions, so we accept two parallel API calls in
        // exchange for not regressing the existing recentOrders view.
        // Latency is wall-clock max(both), not sum.
        const [productsResult, revenueResult, trafficResult, brandResult, basketAovResult] = await Promise.allSettled([
          hydrateProducts(shop, token, user.id, supabase, send, mode),
          hydrateRevenue(shop, token, currency, user.id, bp?.id, supabase, send),
          hydrateTraffic(shop, token, bp?.id, supabase, send),
          hydrateShopBrand(shop, token, user.id, bp?.id, supabase, send, mode),
          hydrateBasketAovs(shop, token, user.id, supabase, send),
        ]);

        if (productsResult.status === "fulfilled") results.products = productsResult.value;
        if (revenueResult.status === "fulfilled") results.revenue = revenueResult.value;
        if (trafficResult.status === "fulfilled") results.traffic = trafficResult.value;
        if (brandResult.status === "fulfilled") results.brand = brandResult.value;
        if (basketAovResult.status === "fulfilled") results.basketAov = basketAovResult.value;

        const allFailed =
          productsResult.status === "rejected" &&
          revenueResult.status === "rejected" &&
          trafficResult.status === "rejected";

        if (allFailed) {
          const reason = productsResult.reason?.message || "Unknown error";
          console.error("[Shopify Hydrate] All fetches failed:", reason);
          send({ type: "error", error: "Could not fetch Shopify data. Check your store connection." });
        } else {
          send({ type: "result", success: true, ...results });
        }
      } catch (err) {
        console.error("[Shopify Hydrate] Unexpected error:", err);
        send({ type: "error", error: err.message || "Hydration failed" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache" },
  });
}

async function hydrateProducts(shop, token, userId, supabase, send, mode = "onboarding") {
  send({ type: "progress", step: "products", status: "Fetching products..." });

  const { products } = await fetchProducts(shop, token);

  // Products are NOT persisted here — only the ones the user picks in
  // SelectProductsStep are inserted via /api/onboarding/select-products.
  const enriched = products.map((p) => ({
    ...p,
    product_url: p.handle ? `https://${shop}/products/${p.handle}` : null,
  }));

  send({ type: "progress", step: "products", status: `Found ${products.length} products`, done: true });

  return { count: products.length, products: enriched, topProducts: enriched.slice(0, 3) };
}

async function hydrateRevenue(shop, token, currency, userId, bpId, supabase, send) {
  send({ type: "progress", step: "revenue", status: "Calculating revenue..." });

  const data = await fetchRevenueOverview(shop, token);

  // 403 / Protected Customer Data not approved — short-circuit; no orders to
  // compute AOV from. Leave economics untouched.
  if (data?.unavailable) {
    send({ type: "progress", step: "revenue", status: "Revenue unavailable (Protected Customer Data not approved)", done: true });
    return { unavailable: true };
  }

  // Build the multi-source AOV breakdown from the orders fetch:
  //   - shopify_meta : paid orders attributed to Meta traffic
  //   - shopify_all  : every paid order in window
  // The cascade picks the highest-confidence source that meets its sample
  // threshold and mirrors that into the existing aov_* columns.
  // Account-wide Past Meta AOV is deliberately not in this cascade — see
  // src/lib/db/aovCascade.js for rationale.
  const shopifyAll = aovFromOrders(data.paidOrders, null, data.windowDays);
  const shopifyMeta = aovFromOrders(data.paidOrders, isMetaAttributedOrder, data.windowDays);

  const breakdown = {
    shopify_meta: shopifyMeta,
    shopify_all: shopifyAll,
  };
  const { winner, source } = resolveAovCascade(breakdown);

  if (bpId) {
    const economicsUpdate = {
      monthly_revenue_cents: Math.round(data.revenue * 100),
      monthly_order_count: data.orderCount,
      revenue_currency: currency,
      revenue_fetched_at: new Date().toISOString(),
      aov_breakdown: breakdown,
    };
    if (source) {
      // Mirror the cascade winner into the legacy columns. We also promote
      // to aov_cents_override so the BrandKit cascade (override > computed)
      // surfaces it to downstream readers (intake, viability, plan gen).
      economicsUpdate.aov_cents = source.cents;
      economicsUpdate.aov_cents_override = source.cents;
      economicsUpdate.aov_source = winner;
      economicsUpdate.aov_sample_size = source.sample;
      economicsUpdate.aov_window_days = source.window_days;
      economicsUpdate.aov_last_synced_at = new Date().toISOString();
    } else {
      // No cascade winner. Reset the synced AOV to 0 but leave the override
      // and source alone — the user may have a correct manual value we
      // shouldn't clobber, and the badge shouldn't claim provenance we lack.
      economicsUpdate.aov_cents = 0;
    }
    await upsertBusinessEconomics(supabase, userId, bpId, economicsUpdate);
  }

  const formatted = data.revenue >= 1000
    ? `$${(data.revenue / 1000).toFixed(1)}k`
    : `$${Math.round(data.revenue)}`;

  send({ type: "progress", step: "revenue", status: `${formatted} revenue (30d)`, done: true });
  return {
    revenue: data.revenue,
    orderCount: data.orderCount,
    aov: data.aov,
    currency,
    aovSource: winner,
    aovBreakdown: breakdown,
  };
}

async function hydrateTraffic(shop, token, bpId, supabase, send) {
  send({ type: "progress", step: "traffic", status: "Analyzing traffic sources..." });

  const [overview, sources] = await Promise.all([
    getTrafficOverview(shop, token),
    getTrafficSources(shop, token),
  ]);

  if (overview?.unavailable || sources?.unavailable) {
    send({ type: "progress", step: "traffic", status: "Traffic analytics requires Shopify Basic+", done: true });
    return { unavailable: true };
  }

  if (bpId) {
    await supabase.from("business_profiles").update({
      traffic_overview: overview,
      traffic_sources: sources,
      traffic_fetched_at: new Date().toISOString(),
    }).eq("id", bpId);
  }

  const sourceCount = Array.isArray(sources) ? sources.length : 0;
  send({ type: "progress", step: "traffic", status: `${sourceCount} traffic sources found`, done: true });
  return { overview, sources };
}

/**
 * Per-product basket AOV — fetches orders WITH line items, computes the
 * average full-basket total whenever each product converts, writes back to
 * products.aov_cents.
 *
 * Two scenarios this serves:
 *   1. SETTINGS re-sync — products already in DB; their AOVs get refreshed.
 *      This is the primary purpose of this step running here.
 *   2. ONBOARDING first-time — products NOT yet in DB (they're inserted by
 *      /api/onboarding/select-products after the user picks). syncProductBasketAovs
 *      returns updated:0 (no rows to touch). select-products handles that
 *      case with its own call to the same helper.
 *
 * Skips silently when there are no orders or no integration credentials —
 * the helper returns updated:0 and we surface that as "no order data" in
 * the progress stream.
 */
async function hydrateBasketAovs(shop, token, userId, supabase, send) {
  send({ type: "progress", step: "basket_aov", status: "Computing per-product basket AOV..." });
  try {
    const { paidOrders, unavailable } = await fetchOrdersWithLineItems(shop, token);
    if (unavailable || !Array.isArray(paidOrders) || paidOrders.length === 0) {
      send({ type: "progress", step: "basket_aov", status: "No order data yet (skipped)", done: true });
      return null;
    }
    const result = await syncProductBasketAovs({ supabase, userId, paidOrders });
    const status = result.updated > 0
      ? `Refreshed ${result.updated} product${result.updated === 1 ? "" : "s"}`
      : "No products to update yet";
    send({ type: "progress", step: "basket_aov", status, done: true });
    return result;
  } catch (err) {
    // Swallow — Shopify can intermittently 403 on protected fields. Don't
    // fail the whole hydrate on this side step.
    console.warn("[Shopify Hydrate] basket-AOV step failed:", err.message);
    send({ type: "progress", step: "basket_aov", status: "Skipped (API issue)", done: true });
    return null;
  }
}

const SHOP_BRAND_QUERY = `
  query {
    shop {
      name
      brand {
        logo { image { url } }
        colors { primary { background foreground } secondary { background foreground } }
      }
    }
  }
`;

async function hydrateShopBrand(shop, token, userId, bpId, supabase, send, mode = "onboarding") {
  send({ type: "progress", step: "brand", status: "Fetching brand settings..." });

  const client = createShopifyClient(shop, token);
  const result = await client.graphql(SHOP_BRAND_QUERY);
  const brand = result.data?.shop?.brand;

  if (!brand) {
    send({ type: "progress", step: "brand", status: "No brand settings found", done: true });
    return { logo: false, colors: false, conflict: false };
  }

  const logoUrl = brand.logo?.image?.url;
  const primaryBg = brand.colors?.primary?.[0]?.background;
  const secondaryBg = brand.colors?.secondary?.[0]?.background;

  // Check for existing brand data
  const { data: existingLogo } = await supabase
    .from("assets")
    .select("id, storage_path")
    .eq("user_id", userId)
    .eq("is_logo", true)
    .limit(1)
    .maybeSingle();

  let existingColors = null;
  if (bpId) {
    const { data: branding, error: brandingError } = await supabase
      .from("branding")
      .select("id, brand_colors")
      .eq("business_id", bpId)
      .single();
    if (brandingError?.code === "PGRST116") {
      // No branding record yet — create one (race condition with brand import)
      const { data: newBranding } = await supabase
        .from("branding")
        .insert({
          business_id: bpId,
          brand_colors: [],
          typography_styles: [],
          brand_voice: [],
          visual_style_tags: [],
          value_props: [],
          words_to_avoid: [],
        })
        .select("id, brand_colors")
        .single();
      existingColors = newBranding;
    } else {
      existingColors = branding;
    }
  }

  const hasExistingLogo = !!existingLogo;
  const hasExistingColors = !!(existingColors?.brand_colors?.primary?.[0]?.hex || existingColors?.brand_colors?.secondary?.[0]?.hex);
  const hasShopifyLogo = !!logoUrl;
  const hasShopifyColors = !!(primaryBg || secondaryBg);
  const hasConflict = (hasExistingLogo && hasShopifyLogo) || (hasExistingColors && hasShopifyColors);

  // In settings mode with conflicts, return data for user to resolve
  if (mode === "settings" && hasConflict) {
    send({ type: "progress", step: "brand", status: "Brand data needs review", done: true });
    return {
      logo: false, colors: false, conflict: true,
      shopifyBrand: {
        logoUrl: logoUrl || null,
        colors: hasShopifyColors ? { primary: primaryBg, secondary: secondaryBg } : null,
      },
      existingBrand: {
        hasLogo: hasExistingLogo,
        logoUrl: existingLogo?.storage_path || null,
        colors: hasExistingColors ? existingColors.brand_colors : null,
      },
    };
  }

  // No conflict — auto-save (onboarding mode or empty fields)
  let logoSaved = false;
  let colorsSaved = false;

  if (hasShopifyLogo && !hasExistingLogo) {
    const shopName = result.data?.shop?.name || "store";
    const sanitizedName = shopName.replace(/[^a-zA-Z0-9-]/g, "_").slice(0, 30);
    const logoResult = await saveImageToAssets({
      imageUrl: logoUrl, fileName: `${sanitizedName}_logo`, userId, supabase,
      category: "logo", description: `${shopName} logo`, sourceUrl: logoUrl, isLogo: true,
    });
    logoSaved = logoResult.success;
  }

  // In onboarding mode, don't auto-save Shopify colors — let the user choose between website vs Shopify colors
  if (mode !== "onboarding" && hasShopifyColors && !hasExistingColors && existingColors) {
    const brandColors = {
      primary: primaryBg ? [{ hex: primaryBg }] : [null],
      secondary: secondaryBg ? [{ hex: secondaryBg }] : [null],
    };
    await supabase.from("branding").update({ brand_colors: brandColors }).eq("id", existingColors.id);
    colorsSaved = true;
  }

  const shopifyColors = hasShopifyColors
    ? { primary: primaryBg ? [{ hex: primaryBg }] : [null], secondary: secondaryBg ? [{ hex: secondaryBg }] : [null] }
    : null;

  const parts = [];
  if (logoSaved) parts.push("logo imported");
  if (colorsSaved) parts.push("brand colors saved");
  if (shopifyColors) parts.push("brand colors found");
  send({ type: "progress", step: "brand", status: parts.length > 0 ? parts.join(", ") : "Brand settings checked", done: true });

  return { logo: logoSaved, colors: colorsSaved, conflict: false, shopifyColors };
}

function parseCents(value) {
  if (value == null) return null;
  const num = parseFloat(value);
  return isNaN(num) ? null : Math.round(num * 100);
}
