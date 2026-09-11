/**
 * Record which product a past campaign was for, once the owner has confirmed it.
 *
 * ## ⚠️ THE INFERENCE WAS BEING THROWN AWAY EVERY TIME
 *
 * `campaigns.product_id` is the tag behind the "Link a product" modal, and almost
 * nothing sets it: 16 of 17 Blot-built campaigns carry one and ONE of 94 imported
 * campaigns does, because the Meta import never writes it. So the planning path
 * inferred each past campaign's product from where its ads pointed, spoke that
 * inference to the owner, got agreement — and then dropped it. The next campaign for
 * the same product started from the same guess, and the owner watched Blot work out
 * something they had already confirmed.
 *
 * Writing it down closes that loop. An inference the owner has agreed to is no longer
 * an inference, and recording it is what makes the SECOND campaign cheaper than the
 * first. It also fills the column that the Link a product modal, the campaign header
 * chip, the landing-page tools and `writeProductLearnings` all already read.
 *
 * ## ⚠️ IT NEVER OVERWRITES A TAG A HUMAN SET
 *
 * The update is conditional on `product_id IS NULL`. A tag that already exists is
 * somebody's explicit answer — possibly from the modal, possibly from a campaign Blot
 * built — and an inferred agreement must never quietly replace it. Silently
 * re-pointing a campaign at a different product would corrupt every future read of
 * that campaign, invisibly.
 *
 * ## ⚠️ AND IT NEVER CREATES A ROW
 *
 * Update only. `syncMetaCampaigns` deliberately refuses to import a campaign it has
 * never seen before, because a campaign that is over should not appear in the owner's
 * list as if it were theirs to manage. Inserting here would defeat that on the exact
 * population it was written for — old, finished campaigns.
 *
 * Best-effort throughout: a tag is a convenience, and failing to write one must never
 * cost a turn.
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
      // ⚠️ The guard that makes this safe to call on agreement rather than on an
      // explicit "link this" — an existing tag is somebody's answer and wins.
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
 * ⚠️ USED, NOT MERELY FOUND. A campaign that was set aside was never spoken as this
 * product's, so agreement to the read says nothing about it. And confirmed ones are
 * already tagged, so there is nothing to write.
 */
export function inferredCampaignIds(pastPerformance) {
  return (pastPerformance?.used || [])
    .filter((u) => u.product_match === "inferred" && u.campaign_id)
    .map((u) => u.campaign_id);
}
