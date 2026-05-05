import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getBusinessEconomics } from "@/lib/db/businessEconomics";

/**
 * GET /api/onboarding/shopify-data
 * Returns persisted Shopify data from DB (products, revenue, traffic).
 * Refresh-safe — reads what hydration already saved.
 */
export async function GET() {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const [productsRes, profileRes, economics] = await Promise.all([
    supabase
      .from("products")
      .select("id, shopify_product_id, title, product_type, product_url, price_cents, currency, selected_for_import")
      .eq("user_id", user.id)
      .order("synced_at", { ascending: false })
      .limit(50),
    supabase
      .from("business_profiles")
      .select("traffic_overview, traffic_sources")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle(),
    getBusinessEconomics(supabase, user.id),
  ]);

  const products = productsRes.data || [];
  const bp = profileRes.data;

  // Fetch default image (sort_order=0) for each product from linked assets
  const productDbIds = products.map((p) => p.id);
  let defaultImageMap = {};
  if (productDbIds.length > 0) {
    const { data: defaultAssets } = await supabase
      .from("assets")
      .select("product_id, storage_path")
      .eq("user_id", user.id)
      .in("product_id", productDbIds)
      .order("sort_order", { ascending: true });

    if (defaultAssets?.length) {
      for (const a of defaultAssets) {
        if (!defaultImageMap[a.product_id]) {
          const { data } = await supabase.storage.from("assets").createSignedUrl(a.storage_path, 31536000);
          defaultImageMap[a.product_id] = data?.signedUrl || null;
        }
      }
    }
  }

  const enrichedProducts = products.map((p) => ({
    ...p,
    default_image_url: defaultImageMap[p.id] || null,
  }));

  const revenue = economics?.monthly_revenue_cents != null
    ? { monthly_revenue_cents: economics.monthly_revenue_cents, monthly_order_count: economics.monthly_order_count, aov_cents: economics.aov_cents, revenue_currency: economics.revenue_currency }
    : null;

  const traffic = bp?.traffic_overview
    ? { traffic_overview: bp.traffic_overview, traffic_sources: bp.traffic_sources }
    : null;

  return NextResponse.json({ products: enrichedProducts, revenue, traffic });
}
