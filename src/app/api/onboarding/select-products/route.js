import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * POST /api/onboarding/select-products
 * Marks selected Shopify products for import during onboarding.
 * Sets selected_for_import = true for given IDs, false for all others.
 */
export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { productIds } = await request.json();

  if (!Array.isArray(productIds) || productIds.length === 0) {
    return NextResponse.json({ error: "productIds array required" }, { status: 400 });
  }

  if (productIds.length > 20) {
    return NextResponse.json({ error: "Maximum 20 products" }, { status: 400 });
  }

  // Reset all to false, then set selected ones to true
  await supabase
    .from("shopify_products")
    .update({ selected_for_import: false })
    .eq("user_id", user.id);

  await supabase
    .from("shopify_products")
    .update({ selected_for_import: true })
    .eq("user_id", user.id)
    .in("shopify_product_id", productIds);

  return NextResponse.json({ success: true, count: productIds.length });
}
