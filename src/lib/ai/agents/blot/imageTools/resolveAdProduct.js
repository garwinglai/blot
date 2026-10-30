/**
 * What a chat ad is of: the catalog product (by id, or by the name the owner typed) and its photo,
 * or a photo they attached this conversation.
 *
 * ⚠️ THE LOGO IS NOT THE PRODUCT. Passed as the product photo it gets drawn as the product (a
 * software subscription shipped as a cardboard box of cables), so the mark is dropped here and the
 * ad goes on without a photo, which is a first-class road, not a fallback.
 *
 * ⚠️ NO PRODUCT MEANS ASK, LIKE A CAMPAIGN DOES (owner call 2026-10-26). Dogfood 2026-10-26: "make 3
 * ads" passed no product, so every ad was written without the product's facts and drawn without its
 * photo (a kraft-wrapped bar for UNREAL, an unbranded candy pile). Unnamed, the product is the one
 * in focus for the conversation, then the live campaign's own, then the catalog's only product;
 * with more than one to choose from, the owner is asked. An empty catalog goes on without one.
 */
import { fetchProductGrounding, resolveProductIdByName } from "@/lib/ai/shared/productImages";
import { resolveBrandLogoAssetId } from "@/lib/ads/creative/resolveBrandLogo";

export const ASK_WHICH_PRODUCT = "Don't make anything yet. Ask in one short line which product these ads are for (typing @ picks one). "
  + "When they answer, call this tool again with that product's id.";

/** The product a chat is about without naming it: the conversation's focus, else the live campaign's. */
async function productInFocus({ supabase, userId, mentionScope, activeCampaignId }) {
  if (mentionScope?.activeProductId) return mentionScope.activeProductId;
  if (!activeCampaignId) return null;
  const { data } = await supabase.from("campaigns").select("product_id")
    .eq("user_id", userId).eq("meta_campaign_id", String(activeCampaignId)).maybeSingle();
  return data?.product_id || null;
}

/** The catalog's products, up to two: none, the only one, or more than one to choose from. */
async function catalog({ supabase, userId }) {
  const { data } = await supabase.from("products").select("id").eq("user_id", userId).limit(2);
  return (data || []).map((r) => r.id);
}

/**
 * The product a chat's ads are for before anything is asked or drawn, by the same rule as
 * resolveAdProduct: the one in focus, the live campaign's, the catalog's only one; more than one to
 * choose from means the owner is asked. Never throws.
 * @returns {Promise<{ productId: string|null } | { needsProduct: true }>}
 */
export async function productForChat(context) {
  const focus = await productInFocus(context).catch(() => null);
  if (focus) return { productId: focus };
  const ids = await catalog(context).catch(() => []);
  return ids.length > 1 ? { needsProduct: true } : { productId: ids[0] || null };
}

/**
 * @param {{ screen?: boolean }} opts screen: the ad shows the owner's screenshot, which is what it is of
 * @returns {Promise<{ ok: true, productId: string|null, productUrls: string[], title: string|null }
 *   | { ok: false, error: string, suggestion: string } | { ok: false, needsProduct: true }>}
 */
export async function resolveAdProduct(context, { productImageUrls = [], productIds = [], productName = null, screen = false }) {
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
  const given = productIds?.[0] || namedId || null;
  let productId = given || (urls.length ? null : await productInFocus(context).catch(() => null));
  if (!productId && !urls.length && !screen) {
    // ⚠️ ONE PRODUCT IS THE PRODUCT (owner call 2026-10-26): Blot, with one row, was asked "which
    // product?" and the owner had to type @Blot. Only a choice is asked.
    const ids = await catalog(context).catch(() => []);
    if (ids.length > 1) return { ok: false, needsProduct: true };
    productId = ids[0] || null;
  }
  const [grounding, logoAssetId] = await Promise.all([
    productId ? fetchProductGrounding(supabase, userId, productId).catch(() => null) : null,
    resolveBrandLogoAssetId(supabase, userId).catch(() => null),
  ]);
  const isTheLogo = (url) => Boolean(logoAssetId && String(url).includes(logoAssetId));
  const productUrls = [...urls, grounding?.image_url].filter((u) => u && !isTheLogo(u)).slice(0, 1);
  return { ok: true, productId, productUrls, title: grounding?.title || null };
}

/** The tool result for a product that could not be resolved: the question, or the error. Pure. */
export function productNotResolved(product) {
  return product.needsProduct
    ? { needs_clarification: "which_product", do_this_next: ASK_WHICH_PRODUCT }
    : { error: product.error, suggestion: product.suggestion };
}
