/**
 * What a chat ad is of: the catalog product (by id, or by the name the owner typed) and its photo,
 * or a photo they attached this conversation.
 *
 * ⚠️ THE LOGO IS NOT THE PRODUCT. Passed as the product photo it gets drawn as the product (a
 * software subscription shipped as a cardboard box of cables), so the mark is dropped here and the
 * ad goes on without a photo, which is a first-class road, not a fallback.
 */
import { fetchProductGrounding, resolveProductIdByName } from "@/lib/ai/shared/productImages";
import { resolveBrandLogoAssetId } from "@/lib/ads/creative/resolveBrandLogo";

/**
 * @returns {Promise<{ ok: true, productId: string|null, productUrls: string[], title: string|null } | { ok: false, error: string, suggestion: string }>}
 */
export async function resolveAdProduct(context, { productImageUrls = [], productIds = [], productName = null }) {
  const { supabase, userId } = context;
  const urls = (productImageUrls || []).filter(Boolean);
  const namedId = !productIds?.length && !urls.length && productName
    ? await resolveProductIdByName(supabase, userId, productName)
    : null;
  if (productName && !namedId && !productIds?.length && !urls.length) {
    return {
      ok: false,
      error: `Couldn't pin down "${productName}" in the catalog.`,
      suggestion: "Either no product matches that name or more than one does. Ask which one they mean, naming the close matches from consult_product_catalog.",
    };
  }
  const productId = productIds?.[0] || namedId || null;
  const [grounding, logoAssetId] = await Promise.all([
    productId ? fetchProductGrounding(supabase, userId, productId).catch(() => null) : null,
    resolveBrandLogoAssetId(supabase, userId).catch(() => null),
  ]);
  const isTheLogo = (url) => Boolean(logoAssetId && String(url).includes(logoAssetId));
  const productUrls = [...urls, grounding?.image_url].filter((u) => u && !isTheLogo(u)).slice(0, 1);
  return { ok: true, productId, productUrls, title: grounding?.title || null };
}
