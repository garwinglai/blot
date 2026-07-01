/**
 * Resolve product images. The `products` table has NO image column — product
 * photos live in the `assets` table (joined by product_id, stored at
 * storage_path) and are served as signed storage URLs. This is the single
 * source for "what's the image for product X", mirroring the bulk join the
 * strategist's tier2Loaders does. Use it anywhere a product image is needed by
 * id; never SELECT image_url from products (that column doesn't exist and the
 * query errors silently).
 */

// Match the products panel + tier2Loaders: cheap one-year signed URLs.
const SIGNED_URL_TTL_SECONDS = 31536000;

/**
 * Map of productId → signed image URL for the given product ids. Picks the
 * first asset per product by sort_order. Missing images are simply absent from
 * the map (fail closed — never throws).
 */
export async function resolveProductImages(supabase, userId, productIds) {
  const ids = (productIds || []).filter(Boolean);
  if (!supabase || !userId || ids.length === 0) return {};

  const { data: assets } = await supabase
    .from("assets")
    .select("product_id, storage_path, sort_order")
    .eq("user_id", userId)
    .in("product_id", ids)
    .order("sort_order", { ascending: true });

  const seen = new Set();
  const firsts = (assets || []).filter((a) => {
    if (seen.has(a.product_id) || !a.storage_path) return false;
    seen.add(a.product_id);
    return true;
  });

  const byProductId = {};
  await Promise.all(
    firsts.map(async (a) => {
      try {
        const { data: signed } = await supabase.storage
          .from("assets")
          .createSignedUrl(a.storage_path, SIGNED_URL_TTL_SECONDS);
        if (signed?.signedUrl) byProductId[a.product_id] = signed.signedUrl;
      } catch (_) {
        /* fail closed — a product with no resolvable image just has none */
      }
    }),
  );
  return byProductId;
}

/**
 * Fetch a product's grounding for creative generation: its title + description
 * (from the products row) plus its signed image URL (resolved from assets, since
 * products has no image column). Returns null for a missing id or row. Shared by
 * the creative-phase generator and the generic generate_ad image tool so the
 * lookup isn't reimplemented per call site.
 *
 * @returns {Promise<{title: string, description: string, image_url: string|null}|null>}
 */
export async function fetchProductGrounding(supabase, userId, productId) {
  if (!productId || !supabase || !userId) return null;
  const { data, error } = await supabase
    .from("products")
    .select("title, description")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.warn("[productImages] product lookup failed:", error.message);
    return null;
  }
  if (!data) return null;
  const imageByProductId = await resolveProductImages(supabase, userId, [productId]);
  return { ...data, image_url: imageByProductId[productId] || null };
}
