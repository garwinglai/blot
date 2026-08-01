/**
 * Shared renderers for the campaign-context string injected into chat.
 *
 * The two context builders pull DIFFERENT data (assembleCampaignContext in buildCampaignContext.js
 * is continuity-rich: plan/health/decisions/learnings; fetchCampaignContext in campaignContext.js
 * is breakdown-rich: geo/placement/device/creative). They are not redundant. The one piece that IS
 * genuinely shared — the account-wide spend-cap block — lives here so it's defined ONCE instead of
 * copy-pasted into both. Each caller passes its own heading to match its surrounding format.
 */

const dollars = (c) => (c == null ? null : `$${(c / 100).toFixed(2)}`);

/**
 * The account-wide spending-limit block. `acct` is the shape returned by
 * getAdAccountSpendingStatus (spendCap, amountSpent, isSpendLimitReached, accountStatus, canDeliver).
 * `heading` is the section header in the caller's own style (plain caps vs markdown ###).
 */
export function buildAccountSpendBlock(acct, heading) {
  const lines = [heading];
  if (acct.spendCap == null) {
    lines.push("- No account spending limit set. Spend is bounded only by each campaign's budget.");
  } else {
    lines.push(
      `- Limit: ${dollars(acct.spendCap)} | Spent against it: ${dollars(acct.amountSpent)} | Remaining: ${dollars(Math.max(0, acct.spendCap - acct.amountSpent))}`,
    );
    if (acct.isSpendLimitReached) {
      lines.push("- REACHED — the whole account is capped, so every active campaign is throttled until the limit is raised or removed.");
    }
  }
  lines.push(`- Account status: ${acct.accountStatus} | Can deliver right now: ${acct.canDeliver ? "yes" : "no"}`);
  lines.push(
    "- You HAVE this number, so answer spend-cap questions directly and never say you can't see it. You can also raise or remove it via set_account_spend_cap; it puts up a confirm step and nothing changes until the owner approves.",
  );
  return lines.join("\n");
}
