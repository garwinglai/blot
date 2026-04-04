import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

/**
 * POST /api/onboarding/select-products
 * Marks selected products for import during onboarding.
 * Keeps selected products, deletes the rest.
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

  // Reset all to unselected, then mark chosen ones
  await supabase
    .from("products")
    .update({ selected_for_import: false })
    .eq("user_id", user.id);

  await supabase
    .from("products")
    .update({ selected_for_import: true })
    .eq("user_id", user.id)
    .in("shopify_product_id", productIds);

  // Delete unselected products — only keep what the user chose
  await supabase
    .from("products")
    .delete()
    .eq("user_id", user.id)
    .eq("selected_for_import", false);

  return NextResponse.json({ success: true, count: productIds.length });
}
