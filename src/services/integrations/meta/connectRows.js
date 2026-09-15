/**
 * What a Meta connect saves on each ad account's row. Shared by embedded signup and
 * the OAuth callback (Meta's redirect fallback) so the two cannot drift.
 *
 * ⚠️ A CONNECT NEVER PICKS A PIXEL OR A DEFAULT ON THE OWNER'S BEHALF. Connect used
 * to save every account's first pixel, which on an account with several pixels was
 * a silent guess. Right after connecting, the owner picks a default account and a
 * default pixel in two modals. A connect only carries over what they already picked,
 * and fills in what has exactly one possible answer.
 */

import { filterAccessibleAdAccounts, extractGrantedBusinessIds } from "./oauth";
import { computePixelStatus } from "@/services/meta/pixel";
import { DEFAULT_ACCOUNT_FLAG, isDefaultAccount } from "@/lib/ads/meta/defaultAdAccount";

/**
 * The ad accounts this grant covers. Each stage is more lenient than the last, and
 * none may empty a list Meta returned: showing more accounts than expected beats
 * locking an owner out of an access they granted.
 *
 *   1. accounts whose business the owner granted (/debug_token granular_scopes)
 *   2. accounts where the token can ADVERTISE or MANAGE
 *   3. everything Meta returned
 */
export function filterGrantedAdAccounts(rawAdAccounts, debugData) {
  const raw = rawAdAccounts || [];
  const grantedBusinessIds = extractGrantedBusinessIds(debugData);
  let accounts = grantedBusinessIds
    ? raw.filter((a) => a?.business?.id && grantedBusinessIds.has(String(a.business.id)))
    : [];
  if (accounts.length === 0) accounts = filterAccessibleAdAccounts(raw);
  if (accounts.length === 0) accounts = raw;
  return accounts;
}

/** The owner's earlier picks, by ad account, from the rows a reconnect replaces. */
export function priorChoicesByAccount(priorRows) {
  const byAccount = new Map();
  for (const row of priorRows || []) {
    if (!row?.ad_account_id) continue;
    const md = row.metadata || {};
    byAccount.set(row.ad_account_id, {
      isDefault: isDefaultAccount(row),
      pixel: md.pixel_id
        ? { pixel_id: md.pixel_id, pixel_name: md.pixel_name, pixel_status: md.pixel_status, pixel_shared: md.pixel_shared }
        : null,
    });
  }
  return byAccount;
}

/** The earlier default if it is still granted, else the only account, else none. */
export function defaultAccountIdAfterConnect(adAccounts, priorChoices) {
  const ids = (adAccounts || []).map((a) => a.id);
  const kept = ids.find((id) => priorChoices?.get(id)?.isDefault);
  if (kept) return kept;
  return ids.length === 1 ? ids[0] : null;
}

/**
 * The pixel to save on one account's row.
 *
 * @param {Object|null} prior   the owner's earlier pick on this account
 * @param {Array|null}  pixels  the account's pixels, or null when the listing failed
 */
export function connectPixelFields(prior, pixels) {
  if (!pixels) return prior || {};
  if (prior && pixels.some((p) => p.id === prior.pixel_id)) return prior;
  if (pixels.length !== 1) return {};
  const [only] = pixels;
  return { pixel_id: only.id, pixel_name: only.name, pixel_status: computePixelStatus(only.last_fired_time) };
}

/** The choice fields for one account's row metadata. */
export function accountChoiceFields({ accountId, defaultAccountId, prior, pixels }) {
  return {
    ...connectPixelFields(prior?.pixel || null, pixels),
    ...(accountId === defaultAccountId ? { [DEFAULT_ACCOUNT_FLAG]: true } : {}),
  };
}
