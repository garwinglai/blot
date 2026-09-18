import { defaultAdAccountRow, isDefaultAccount, needsDefaultAccount } from "./defaultAdAccount";

// The columns both routes read the rows with, so neither drops a field the other maps.
export const META_ACCOUNT_COLUMNS = "id, ad_account_id, metadata, connected_at";

/**
 * The body of GET /api/integrations/meta/accounts, built from the owner's Meta rows.
 *
 * ⚠️ One shape in two routes. The embedded-signup connect returns this for the rows it
 * just saved, and the client seeds the accounts cache with it so the default-account
 * dialog opens the moment the connect ends. A second copy of this mapping would let
 * the seeded list and the fetched one disagree. See MetaDefaultsFlow.
 *
 * @param {Array} rows Rows from rowsForUser, with id, ad_account_id, metadata, connected_at.
 */
export function metaAccountsPayload(rows) {
  const integrations = (rows || []).filter((r) => r.ad_account_id);
  const defaultAccountId = defaultAdAccountRow(integrations)?.ad_account_id || null;

  const accounts = integrations
    .map((int) => ({
      id: int.ad_account_id,
      integrationId: int.id,
      name: int.metadata?.ad_account_name || int.ad_account_id,
      currency: int.metadata?.ad_account_currency || "USD",
      status: int.metadata?.ad_account_status || 1,
      connectedAt: int.connected_at,
      isDefault: isDefaultAccount(int),
      // ⚠️ THE ID TRAVELS WITH THE NAME. A plan can pin a pixel other than this
      // account's default, and a name with no id to check it against is how the
      // wrong pixel gets named on the page an owner uses to verify tracking.
      pixelId: int.metadata?.pixel_id || null,
      pixelName: int.metadata?.pixel_name || null,
    }))
    .sort((a, b) => Number(b.id === defaultAccountId) - Number(a.id === defaultAccountId));

  return {
    accounts,
    count: accounts.length,
    defaultAccountId,
    needsDefault: needsDefaultAccount(integrations),
  };
}
