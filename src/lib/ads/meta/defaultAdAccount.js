/**
 * Which connected ad account a read is about, and which pixel belongs to it.
 *
 * ⚠️ ONE RULE, EVERY READER. An owner with several ad accounts is usually running
 * several businesses. When the chat tools read one row, the strategist another and
 * push a third, Blot plans one business's campaign on another business's pixel, and
 * nothing looks wrong because every number is real. The rule:
 *
 *   1. the account named for this work (a plan's pin, this chat's pick)
 *   2. the owner's default, picked right after connecting Meta
 *   3. the oldest connected account, which only happens on connections made before
 *      defaults existed
 *
 * ⚠️ `rows` MUST COME FROM rowsForUser. Step 3 is only stable because that read is
 * ordered; an unordered select can return a different "first" row on each request.
 *
 * ⚠️ THE DEFAULT PIXEL IS THE PIXEL SAVED ON THE DEFAULT ACCOUNT. There is no second
 * flag for it. A pixel belongs to an ad account, so a separate flag could leave the
 * default pixel on one business while the default account is another.
 *
 * No imports, so the Settings card can use it too.
 */

export const DEFAULT_ACCOUNT_FLAG = "is_default_ad_account";

export function isDefaultAccount(row) {
  return row?.metadata?.[DEFAULT_ACCOUNT_FLAG] === true;
}

/** The owner's default account row, else the oldest connected one. */
export function defaultAdAccountRow(rows) {
  const accounts = (rows || []).filter((r) => r?.ad_account_id);
  return accounts.find(isDefaultAccount) || accounts[0] || null;
}

/**
 * The row for the account named for this work, else the default.
 *
 * A named account that is no longer connected falls back to the default rather than
 * to nothing. The launch review shows the account by name, so the owner sees it.
 */
export function accountRowFor(rows, adAccountId = null) {
  if (adAccountId) {
    const named = (rows || []).find((r) => r?.ad_account_id === adAccountId);
    if (named) return named;
  }
  return defaultAdAccountRow(rows);
}

/** Several accounts and none marked: the owner still has a choice to make. */
export function needsDefaultAccount(rows) {
  const accounts = (rows || []).filter((r) => r?.ad_account_id);
  return accounts.length > 1 && !accounts.some(isDefaultAccount);
}
