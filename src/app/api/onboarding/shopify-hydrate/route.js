/**
 * Shopify Hydration API
 * POST /api/onboarding/shopify-hydrate
 *
 * Fetches products, revenue, and traffic from Shopify API in parallel.
 * Streams progress as NDJSON. Saves results to shopify_products + business_profiles.
 */

import { getIntegration } from "@/lib/utils/getIntegration";
import { fetchProducts } from "@/services/shopify/products";
import { fetchRevenueOverview } from "@/services/shopify/revenue";
import { getTrafficOverview, getTrafficSources } from "@/services/shopify/analytics";

export async function POST() {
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
    const { data: newBp } = await supabase
      .from("business_profiles")
      .insert({ user_id: user.id })
      .select("id")
      .single();
    bp = newBp;
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event) => {
        controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };

      const results = { products: null, revenue: null, traffic: null };

      try {
        // Three parallel fetches — each independent via allSettled
        const [productsResult, revenueResult, trafficResult] = await Promise.allSettled([
          hydrateProducts(shop, token, user.id, supabase, send),
          hydrateRevenue(shop, token, currency, bp?.id, supabase, send),
          hydrateTraffic(shop, token, bp?.id, supabase, send),
        ]);

        if (productsResult.status === "fulfilled") results.products = productsResult.value;
        if (revenueResult.status === "fulfilled") results.revenue = revenueResult.value;
        if (trafficResult.status === "fulfilled") results.traffic = trafficResult.value;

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

async function hydrateProducts(shop, token, userId, supabase, send) {
  send({ type: "progress", step: "products", status: "Fetching products..." });

  const { products } = await fetchProducts(shop, token);

  if (products.length > 0) {
    const rows = products.map((p) => ({
      user_id: userId,
      shopify_product_id: p.id,
      title: p.title,
      status: p.status,
      product_type: p.productType,
      image_url: p.image,
      price_cents: parseCents(p.variants?.[0]?.price),
      cost_cents: parseCents(p.variants?.[0]?.costPerItem),
      currency: p.variants?.[0]?.currency || "USD",
      variants: p.variants || [],
      synced_at: new Date().toISOString(),
    }));

    await supabase
      .from("shopify_products")
      .upsert(rows, { onConflict: "user_id,shopify_product_id" });
  }

  send({ type: "progress", step: "products", status: `Imported ${products.length} products`, done: true });
  return { count: products.length, topProducts: products.slice(0, 3) };
}

async function hydrateRevenue(shop, token, currency, bpId, supabase, send) {
  send({ type: "progress", step: "revenue", status: "Calculating revenue..." });

  const data = await fetchRevenueOverview(shop, token);

  if (bpId) {
    await supabase.from("business_profiles").update({
      monthly_revenue_cents: Math.round(data.revenue * 100),
      monthly_order_count: data.orderCount,
      aov_cents: Math.round(data.aov * 100),
      revenue_currency: currency,
      revenue_fetched_at: new Date().toISOString(),
    }).eq("id", bpId);
  }

  const formatted = data.revenue >= 1000
    ? `$${(data.revenue / 1000).toFixed(1)}k`
    : `$${Math.round(data.revenue)}`;

  send({ type: "progress", step: "revenue", status: `${formatted} revenue (30d)`, done: true });
  return { revenue: data.revenue, orderCount: data.orderCount, aov: data.aov, currency };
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

function parseCents(value) {
  if (value == null) return null;
  const num = parseFloat(value);
  return isNaN(num) ? null : Math.round(num * 100);
}
