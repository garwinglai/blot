import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * GET /api/onboarding/shopify-data
 * Returns persisted Shopify data from DB (products, revenue, traffic).
 * Refresh-safe — reads what hydration already saved.
 */
export async function GET() {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const [productsRes, profileRes] = await Promise.all([
    supabase
      .from("shopify_products")
      .select("shopify_product_id, title, product_type, image_url, price_cents, currency, selected_for_import")
      .eq("user_id", user.id)
      .order("synced_at", { ascending: false })
      .limit(50),
    supabase
      .from("business_profiles")
      .select("monthly_revenue_cents, monthly_order_count, aov_cents, revenue_currency, traffic_overview, traffic_sources")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const products = productsRes.data || [];
  const bp = profileRes.data;

  const revenue = bp?.monthly_revenue_cents != null
    ? { monthly_revenue_cents: bp.monthly_revenue_cents, monthly_order_count: bp.monthly_order_count, aov_cents: bp.aov_cents, revenue_currency: bp.revenue_currency }
    : null;

  const traffic = bp?.traffic_overview
    ? { traffic_overview: bp.traffic_overview, traffic_sources: bp.traffic_sources }
    : null;

  return NextResponse.json({ products, revenue, traffic });
}
