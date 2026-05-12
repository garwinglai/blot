/**
 * Meta Product Catalogs API — read-only helpers.
 *
 * Catalog availability gates Advantage+ Shopping Campaigns (ASC):
 *   - ASC requires a catalog assigned to the ad account
 *   - Without a catalog, the strategist must use Manual Sales (with or without
 *     Advantage+ Audience expansion) instead of ASC
 *
 * Catalogs are typically synced from Shopify via Meta Commerce Manager (one-
 * click connection) but can also be manually uploaded via CSV/feed URL.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "@/services/meta/utils";

/**
 * List product catalogs reachable for an ad account.
 *
 * Meta does NOT expose product_catalogs as an edge on /act_{ad_account_id}
 * (that returns "(#100) Tried accessing nonexisting field"). Catalogs live
 * under the **Business** that owns the ad account, so we walk:
 *   GET /act_{account_id}?fields=business{owned_product_catalogs.limit(10){id,name,product_count}}
 *
 * Single round-trip, no extra calls. Returns array of catalogs (most accounts
 * have 0 or 1; some agencies have multiple). Caller picks the first as the
 * default for ASC binding.
 *
 * Failure soft → returns []. Caller treats empty array as "no catalog
 * available" — strategist falls back to Manual delivery types.
 *
 * @returns {Promise<Array<{ id: string, name: string, product_count: number }>>}
 */
export async function getProductCatalogsForAdAccount(accessToken, adAccountId) {
  if (!accessToken || !adAccountId) return [];
  try {
    const client = createMetaClient(accessToken);
    const accountId = normalizeAdAccountId(adAccountId);
    const res = await client.request(`/${accountId}`, {
      params: {
        fields: "business{owned_product_catalogs.limit(10){id,name,product_count}}",
      },
    });
    const list = res?.business?.owned_product_catalogs?.data;
    if (!Array.isArray(list)) return [];
    return list
      .filter((c) => c?.id)
      .map((c) => ({
        id: c.id,
        name: c.name || "Unnamed catalog",
        product_count: typeof c.product_count === "number" ? c.product_count : 0,
      }));
  } catch (err) {
    // Soft-fail: many ad accounts aren't tied to a Business asset (personal
    // accounts, sandboxes, brand-new accounts), and that's not an error
    // condition for the strategist — it just means ASC isn't an upgrade path.
    // Log at info level so we still see the message during dev without
    // creating noise in production logs.
    console.log("[meta/catalogs] no catalog reachable:", err.message);
    return [];
  }
}
