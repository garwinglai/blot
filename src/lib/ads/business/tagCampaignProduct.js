/**
 * Record which product a past campaign was for, once the owner has confirmed it.
 *
 * `campaigns.product_id` is the tag behind the "Link a product" modal, and the Meta
 * import never writes it. The planning path infers a past campaign's product from
 * where its ads pointed. Once the owner agrees, writing it down means the next
 * campaign for that product starts from a fact instead of the same guess.
 *
 * ⚠️ Never overwrites a tag. The update is conditional on `product_id IS NULL`,
 * because an existing tag is somebody's explicit answer and an inferred agreement
 * must not quietly replace it.
 *
 * ⚠️ Never creates a row. `syncMetaCampaignsToDb` refuses to import archived
 * campaigns it has not seen, so a finished campaign does not appear in the owner's
 * list. Inserting here would defeat that.
 *
 * Best-effort throughout: failing to write a tag must never cost a turn.
 */

/**
 * @param {Object} p
 * @param {string} p.productId          the product to link to
 * @param {string[]} p.metaCampaignIds  Meta campaign ids (PastAdSet.campaign_id)
 * @returns {Promise<{tagged: string[], names: string[]}>} what was actually written
 */
export async function tagCampaignsToProduct({ supabase, userId, productId, metaCampaignIds }) {
  const ids = [...new Set((metaCampaignIds || []).filter((id) => typeof id === "string" && id))];
  if (!supabase || !userId || !productId || !ids.length) return { tagged: [], names: [] };

  try {
    const { data, error } = await supabase
      .from("campaigns")
      .update({ product_id: productId })
      .eq("user_id", userId)
      .in("meta_campaign_id", ids)
      // ⚠️ An existing tag is somebody's answer and wins.
      .is("product_id", null)
      .select("meta_campaign_id, name");
    if (error) {
      console.warn("[tagCampaignsToProduct] write failed:", error.message);
      return { tagged: [], names: [] };
    }
    return {
      tagged: (data || []).map((r) => r.meta_campaign_id).filter(Boolean),
      names: (data || []).map((r) => r.name).filter(Boolean),
    };
  } catch (err) {
    console.warn("[tagCampaignsToProduct] threw:", err?.message);
    return { tagged: [], names: [] };
  }
}

/**
 * The campaigns a diagnosis USED and had only inferred — the ones an agreement turns
 * into a fact.
 *
 * Used, not merely found. A set-aside campaign was never spoken as this product's, so
 * agreement says nothing about it. Confirmed ones are already tagged.
 */
export function inferredCampaignIds(pastPerformance) {
  return (pastPerformance?.used || [])
    .filter((u) => u.product_match === "inferred" && u.campaign_id)
    .map((u) => u.campaign_id);
}
