/**
 * WHICH ad account a read is about, when the owner has more than one.
 *
 * ## ⚠️ THE BUG THIS EXISTS FOR: `.maybeSingle()` ON A MULTI-ACCOUNT USER
 *
 * Meta integration is one `user_integrations` row PER connected ad account. So any
 * query that ends in `.single()` or `.maybeSingle()` ERRORS the moment an owner
 * connects a second account — and when the caller destructures only `{ data }`, that
 * error vanishes and the result reads as "not connected".
 *
 * Live 2026-09-10, garwing@blot.dev has two active rows, both with tokens:
 *
 *     act_1100910305500762   Blot Ads Manager
 *     act_536859234663026    NextPlate Ad Account
 *
 * `loadPastMetaAdSets` did exactly that, so it returned null, so `relevanceMatcher`
 * never ran, so the whole past-campaign matching feature was silently dead for the
 * only account that had enough history to use it. Nothing logged.
 *
 * This is a known trap in this codebase and it keeps recurring — it previously broke
 * the launch pickers and dropped the pixel from the strategist's context. Reach for
 * this resolver rather than writing the query again.
 *
 * ## The three answers, and why "needs a choice" is one of them
 *
 * With one account there is nothing to ask. With one already chosen for this
 * conversation, use it. With several and none chosen, the honest answer is NOT to pick
 * the first row — it is to say a choice is needed, so the caller can ask. Guessing here
 * means reading one business's campaign history to plan another's, which is worse than
 * reading none: the numbers look real and belong to someone else.
 *
 * ## ⚠️ NO ACCOUNT-WIDE DEFAULT, DELIBERATELY
 *
 * An earlier draft of this file stored a default on the integration row. That was
 * wrong twice over. It added a key that was read and never written — the same shape as
 * `force_use_past_data`, a flag two files read and nothing sets, whose comment still
 * describes a UI that was never built. And an owner running several businesses does not
 * have a default; they have a different answer per campaign. So the choice is scoped to
 * the conversation (`conversations.metadata.selected_ad_account_id`, which the chat
 * route already writes) or pinned to a plan, and there is no third place to look.
 */

import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";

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
    // ⚠️ A PIN THAT NO LONGER RESOLVES IS NOT A REASON TO SUBSTITUTE ANOTHER ACCOUNT.
    // The owner chose that one; if it is gone, say so rather than quietly reading a
    // different business's numbers under the name of the campaign they pinned.
    if (pinned) return { integration: pinned, accounts, needsChoice: false, reason: "pinned" };
    return { integration: null, accounts, needsChoice: true, reason: "pinned_account_missing" };
  }

  if (usable.length === 1) {
    return { integration: usable[0], accounts, needsChoice: false, reason: "only_account" };
  }

  /**
   * ## ⚠️ ASKED ONCE, NOT ONCE PER CONVERSATION
   *
   * This function's own docblock has always said a per-campaign pin "outranks their
   * account-wide default" — and there was no account-wide default. So an owner with two
   * accounts was asked which one EVERY time they started a campaign, and every one of
   * those turns spent a round trip and a message on a question they had already answered.
   * The owner's note: "instead of asking for pixel and meta account so often (waste of
   * token and time) i want to be able to set a default."
   *
   * The default is written by the picker itself (see rememberDefaultAdAccount), so the
   * question is asked the first time and never again. It is still only a DEFAULT: a
   * per-campaign pin beats it, and changing it is one pick away.
   */
  const preferred = usable.find((r) => r?.metadata?.is_default_ad_account === true);
  if (preferred) {
    return { integration: preferred, accounts, needsChoice: false, reason: "account_default" };
  }

  // Several, none chosen and no default. Ask. Do not guess.
  return { integration: null, accounts, needsChoice: true, reason: "multiple_unchosen" };
}

/**
 * Remember the account the owner just picked as their default.
 *
 * ⚠️ FIRST PICK WINS, AND A LATER PICK MOVES IT. Their most recent explicit choice is the
 * best statement of which account they work in, so this always writes — an owner who
 * switches has switched. What it must never do is write a default nobody chose, which is
 * why only the picker calls it.
 *
 * ⚠️ ONE ROW HOLDS THE FLAG. Clearing it from the others is what stops two defaults
 * existing, which would make `find` above depend on row order — the exact bug
 * pixelIntegrationRows documents from the other direction.
 *
 * Best effort: a failure costs one more picker, never the turn.
 */
export async function rememberDefaultAdAccount({ supabase, userId, adAccountId }) {
  if (!supabase || !userId || !adAccountId) return { saved: false, reason: "missing_args" };

  const { data: rows, error } = await rowsForUser(supabase, userId, "id, ad_account_id, metadata");
  if (error || !rows?.length) return { saved: false, reason: "read_failed" };

  const target = rows.find((r) => r.ad_account_id === adAccountId);
  if (!target) return { saved: false, reason: "unknown_account" };
  if (target.metadata?.is_default_ad_account === true
    && rows.every((r) => r.id === target.id || r.metadata?.is_default_ad_account !== true)) {
    return { saved: true, reason: "already_default" };
  }

  for (const row of rows) {
    const shouldBe = row.id === target.id;
    if (Boolean(row.metadata?.is_default_ad_account) === shouldBe) continue;
    const next = { ...(row.metadata || {}) };
    if (shouldBe) next.is_default_ad_account = true;
    else delete next.is_default_ad_account;
    const { error: writeErr } = await supabase
      .from("user_integrations")
      .update({ metadata: next })
      .eq("id", row.id)
      .eq("user_id", userId);
    if (writeErr) return { saved: false, reason: "write_failed" };
  }
  return { saved: true, reason: "set" };
}
