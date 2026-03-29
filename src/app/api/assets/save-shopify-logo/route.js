/**
 * POST /api/assets/save-shopify-logo
 * Deferred logo save — used when user resolves a brand conflict
 * and picks the Shopify logo over their existing one.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { saveImageToAssets } from "@/services/assets";

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { logoUrl } = await request.json();
  if (!logoUrl) {
    return Response.json({ error: "logoUrl required" }, { status: 400 });
  }

  // Remove existing logo(s) before saving the new one
  await supabase
    .from("assets")
    .delete()
    .eq("user_id", user.id)
    .eq("is_logo", true);

  const result = await saveImageToAssets({
    imageUrl: logoUrl,
    fileName: "shopify_logo",
    userId: user.id,
    supabase,
    category: "logo",
    description: "Logo from Shopify",
    sourceUrl: logoUrl,
    isLogo: true,
  });

  if (!result.success) {
    return Response.json({ error: result.error || "Failed to save logo" }, { status: 500 });
  }

  return Response.json({ success: true, asset: result.data });
}
