/**
 * Which ad account a read is about, when the owner has more than one.
 *
 * ⚠️ Meta integration is one `user_integrations` row per connected ad
 * account. A query ending in `.single()` or `.maybeSingle()` errors the
 * moment an owner connects a second account, and a caller that destructures
 * only `{ data }` swallows that error and reads the result as "not
 * connected". This trap has recurred in this codebase — reach for this
 * resolver rather than writing the query again.
 *
 * The three answers, and why "needs a choice" is one of them: with one
 * account there is nothing to ask; with one already chosen (pinned to this
 * campaign, or the account-wide default), use it; with several and neither
 * set, the honest answer is not to pick the first row but to say a choice is
 * needed. Guessing here means reading one business's campaign history to
 * plan another's, which is worse than reading none: the numbers look real
 * and belong to someone else.
 */

import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { DEFAULT_ACCOUNT_FLAG, isDefaultAccount } from "./defaultAdAccount";

export const AD_ACCOUNT_COLUMNS = "id, access_token, ad_account_id, metadata, created_at";

/**
 * Shape one row for the account choice card.
 *
 * ⚠️ `id` and `name`, NOT `ad_account_id` — AdAccountSelectionChoice reads `account.id`
 * and `account.name`, and the chat route validates the `selectedAdAccountId` that comes
 * back. Matching the existing card's shape is what makes this reuse rather than a
 * second picker.
 */
export function toAdAccountChoice(row) {
  return {
    id: row?.ad_account_id || null,
    name: row?.metadata?.ad_account_name || row?.ad_account_id || "Unnamed ad account",
    currency: row?.metadata?.currency || null,
  };
}

/**
 * Resolve the ad account to read from.
 *
 * @param {Object} p
 * @param {Object} p.supabase
 * @param {string} p.userId
 * @param {string|null} [p.preferredAdAccountId] The account pinned to THIS campaign, if
 *   any. Always wins — a per-campaign pin is a decision the owner already made about
 *   this specific piece of work, and it outranks their account-wide default.
 * @returns {Promise<{
 *   integration: Object|null,   the row to use, when one is settled
 *   accounts: Object[],         every connected account, for a picker
 *   needsChoice: boolean,       several accounts and nothing says which
 *   reason: string|null
 * }>}
 */
export async function resolveAdAccount({ supabase, userId, preferredAdAccountId = null } = {}) {
  const empty = { integration: null, accounts: [], needsChoice: false, reason: null };
  if (!supabase || !userId) return { ...empty, reason: "missing_args" };

  // Stable order, and NO .maybeSingle() — see the header.
  const { data: rows, error } = await rowsForUser(supabase, userId, AD_ACCOUNT_COLUMNS);
  if (error) return { ...empty, reason: "read_failed" };

  const usable = (rows || []).filter((r) => r?.ad_account_id && r?.access_token);
  const accounts = usable.map(toAdAccountChoice);

  if (usable.length === 0) return { ...empty, accounts, reason: "not_connected" };

  if (preferredAdAccountId) {
    const pinned = usable.find((r) => r.ad_account_id === preferredAdAccountId);
    // ⚠️ A pin that no longer resolves is not a reason to substitute another
    // account. The owner chose that one; if it is gone, say so rather than
    // quietly reading a different business's numbers under the pinned name.
    if (pinned) return { integration: pinned, accounts, needsChoice: false, reason: "pinned" };
    return { integration: null, accounts, needsChoice: true, reason: "pinned_account_missing" };
  }

  if (usable.length === 1) {
    return { integration: usable[0], accounts, needsChoice: false, reason: "only_account" };
  }

  // Account-wide default, written by the picker itself (see
  // rememberDefaultAdAccount): the owner is asked once, not every campaign.
  // It is still only a default — a per-campaign pin beats it.
  const preferred = usable.find(isDefaultAccount);
  if (preferred) {
    return { integration: preferred, accounts, needsChoice: false, reason: "account_default" };
  }

  // Several, none chosen and no default. Ask. Do not guess.
  return { integration: null, accounts, needsChoice: true, reason: "multiple_unchosen" };
}

/**
 * Remember the account the owner just picked as their default.
 *
 * ⚠️ A later pick moves the default. Their most recent explicit choice is the
 * best statement of which account they work in, so this always writes — an
 * owner who switches has switched. It must never write a default nobody
 * chose, which is why only the picker calls it.
 *
 * ⚠️ Only one row holds the flag. Clearing it from the others is what stops
 * two defaults existing, which would make `find` above depend on row order
 * (the same instability pixelIntegrationRows guards against for reads).
 *
 * Best effort: a failure costs one more picker, never the turn.
 *
 * Written by the chat account picker and by the default-account modal shown right
 * after connecting Meta.
 */
export async function rememberDefaultAdAccount({ supabase, userId, adAccountId }) {
  if (!supabase || !userId || !adAccountId) return { saved: false, reason: "missing_args" };

  const { data: rows, error } = await rowsForUser(supabase, userId, "id, ad_account_id, metadata");
  if (error || !rows?.length) return { saved: false, reason: "read_failed" };

  const target = rows.find((r) => r.ad_account_id === adAccountId);
  if (!target) return { saved: false, reason: "unknown_account" };
  if (isDefaultAccount(target)
    && rows.every((r) => r.id === target.id || !isDefaultAccount(r))) {
    return { saved: true, reason: "already_default" };
  }

  for (const row of rows) {
    const shouldBe = row.id === target.id;
    if (Boolean(row.metadata?.[DEFAULT_ACCOUNT_FLAG]) === shouldBe) continue;
    const next = { ...(row.metadata || {}) };
    if (shouldBe) next[DEFAULT_ACCOUNT_FLAG] = true;
    else delete next[DEFAULT_ACCOUNT_FLAG];
    const { error: writeErr } = await supabase
      .from("user_integrations")
      .update({ metadata: next })
      .eq("id", row.id)
      .eq("user_id", userId);
    if (writeErr) return { saved: false, reason: "write_failed" };
  }
  return { saved: true, reason: "set" };
}
