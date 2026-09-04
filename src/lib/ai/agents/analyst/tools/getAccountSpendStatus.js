/**
 * get_account_spend_status tool — read the live AD-ACCOUNT spending limit.
 *
 * The account spend cap lives in Meta's billing system, not in the campaign data injected into
 * the prompt, so chat has no way to answer "what's my spend cap?" without this. Read-only; money
 * is returned as dollar strings so it can't be misread as cents.
 */

import { tool } from "ai";
import { z } from "zod";
import { formatMoney } from "@/lib/utils/money";
import { getAdAccountSpendingStatus } from "@/services/meta/campaigns/read";

export function createGetAccountSpendStatusTool(context) {
  const { metaAccessToken, adAccountId, hasCampaignContext, adCurrency = "USD" } = context || {};

  return tool({
    description:
      "Read the live AD-ACCOUNT spending limit (spend cap), how much the account has spent, and " +
      "whether it can deliver right now. Call this whenever the user asks about their account spend " +
      "cap or spending limit, or says they just changed it, so you report the current value from Meta.",
    inputSchema: z.object({}),
    execute: async () => {
      if (!metaAccessToken || !adAccountId) {
        return JSON.stringify({ error: "Meta isn't connected, so I can't read your account spending limit." });
      }
      try {
        const a = await getAdAccountSpendingStatus(metaAccessToken, adAccountId);
        // Meta reports the account's own currency on this call — use it, or the
        // owner reads a EUR spend cap as dollars and sets the wrong number.
        const dollars = (c) => (c == null ? null : formatMoney(c, a.currency || adCurrency, { precision: "exact" }));
        const result = {
          spend_cap: a.spendCap == null ? "No limit set" : dollars(a.spendCap),
          amount_spent: dollars(a.amountSpent),
          remaining: a.spendCap == null ? null : dollars(Math.max(0, a.spendCap - a.amountSpent)),
          can_deliver: a.canDeliver,
          is_spend_limit_reached: a.isSpendLimitReached,
          account_status: a.accountStatus,
        };
        // You can change this yourself — lead with offering to, not with manual steps.
        if (hasCampaignContext && a.accountStatus === "active") {
          result.blot_can_change_it =
            "You can raise or remove this cap for the user yourself with the set_account_spend_cap tool " +
            "(it surfaces a confirm step; nothing changes until they approve). OFFER to do it. Do not " +
            "tell them to go to Meta settings unless they'd rather do it themselves.";
        }
        return JSON.stringify(result);
      } catch {
        return JSON.stringify({ error: "I couldn't read your account status from Meta just now — try again in a moment." });
      }
    },
  });
}
