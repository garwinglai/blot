/**
 * Which product the campaign in scope is selling, from the campaign row itself.
 *
 * ⚠️ THE LAST RESORT THAT IS ACTUALLY THE COMMON CASE. A page tool reaches for the product three
 * ways: the turn's active product (only set when the owner mentioned one), the plan's
 * `product_focus` (only exists for a campaign Blot planned), and this. On a campaign opened from
 * the report — no mention, no plan, which is most of them — the first two are both null and the
 * campaign row is the only place the link survives. It is how the campaign got an analysis at all:
 * the owner linked a product to it by hand.
 *
 * ⚠️ AND A NULL product_id IS NOT COSMETIC. `loadAuditProduct` returns nothing without it, so the
 * page read runs with no price and no product name — which silently switches off the match check,
 * the one finding a page read cannot make from the page alone ("your record says $37, the page says
 * $59"). Live on blot.dev the first recheck stored `product_id: null` beside five earlier rows that
 * all carried it, and that read was thinner than every one before it with nothing to show why.
 *
 * One query pair, shared, because both page tools need the same two facts and were about to grow
 * two copies of it.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @param {Object} context  tool context ({ supabase, userId, activeCampaignId })
 * @returns {Promise<{productId: string|null, productUrl: string|null}>} never throws
 */
export async function resolveCampaignProduct(context = {}) {
  const empty = { productId: null, productUrl: null };
  const { supabase, userId, activeCampaignId } = context;
  if (!supabase || !userId || !activeCampaignId) return empty;
  try {
    // The id in scope is a UUID for a Blot campaign and a numeric Meta id for an imported one,
    // which is the case this fallback mostly exists for.
    const isUuid = UUID_RE.test(activeCampaignId);
    const { data: campaign } = await supabase
      .from("campaigns")
      .select("product_id")
      .eq("user_id", userId)
      .eq(isUuid ? "id" : "meta_campaign_id", activeCampaignId)
      .maybeSingle();
    if (!campaign?.product_id) return empty;
    const { data: product } = await supabase
      .from("products")
      .select("product_url")
      .eq("user_id", userId)
      .eq("id", campaign.product_id)
      .maybeSingle();
    return { productId: campaign.product_id, productUrl: product?.product_url || null };
  } catch (err) {
    console.warn("[campaignProduct] lookup failed:", err.message);
    return empty;
  }
}
