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
/**
 * The product id behind a NAME the user typed in prose.
 *
 * ⚠️ Why this exists: dogfooding 2026-08-11, on the analysis refresh path, Blot said
 * "type @ to pick the product and I'll generate right away" — three times. The owner
 * had already named the product in words, and the answer to "which product" was sitting
 * in their own catalog. Making them re-enter it as a chip is asking them to do a lookup
 * the server can do, and the ad never got made.
 *
 * Exact title first, then a unique prefix, then a unique substring. AMBIGUITY RETURNS
 * NULL on purpose: with two products called "Pad", guessing one and building an ad
 * around it is worse than asking, and asking is what the caller falls back to.
 *
 * @returns {Promise<string|null>} the product id, or null if unknown or ambiguous
 */
export async function resolveProductIdByName(supabase, userId, name) {
  const needle = typeof name === "string" ? name.trim().toLowerCase() : "";
  if (!needle || !supabase || !userId) return null;
  const { data, error } = await supabase
    .from("products")
    .select("id, title")
    .eq("user_id", userId);
  if (error || !Array.isArray(data)) {
    if (error) console.warn("[productImages] name lookup failed:", error.message);
    return null;
  }
  const titled = data.filter((p) => p?.id && typeof p.title === "string");
  const norm = (t) => t.trim().toLowerCase();

  const exact = titled.filter((p) => norm(p.title) === needle);
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) return null;

  const prefix = titled.filter((p) => norm(p.title).startsWith(needle));
  if (prefix.length === 1) return prefix[0].id;
  if (prefix.length > 1) return null;

  const contains = titled.filter(
    (p) => norm(p.title).includes(needle) || needle.includes(norm(p.title)),
  );
  return contains.length === 1 ? contains[0].id : null;
}

export async function fetchProductGrounding(supabase, userId, productId) {
  if (!productId || !supabase || !userId) return null;
  const { data, error } = await supabase
    .from("products")
    // ⚠️ THE PRICE IS A FACT THE PICTURE IS ALLOWED TO SHOW, and it was not being
    // fetched — so the art director had no legitimate figure to work with, wrote
    // "$59 / month" from what it knew of the business, and the invented-figure
    // check correctly called that unsupplied and stripped it. The ad shipped
    // reading "/ month" with no number. Handing over the real price is the fix at
    // both ends: it is allowed in the frame, and it is worth showing.
    .select("title, description, price_cents")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.warn("[productImages] product lookup failed:", error.message);
    return null;
  }
  if (!data) return null;
  const imageByProductId = await resolveProductImages(supabase, userId, [productId]);
  // Formatted here rather than at each caller: a raw cents integer is not a figure
  // anyone can match against what lands in the picture.
  const cents = Number(data.price_cents);
  const price = Number.isFinite(cents) && cents > 0
    ? `$${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)}`
    : null;
  return { ...data, price, image_url: imageByProductId[productId] || null };
}
