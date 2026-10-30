/**
 * set_account_spend_cap tool — raise or remove the AD-ACCOUNT spending limit.
 *
 * Account-level: it affects EVERY active campaign, not just the one in view. The tool reads
 * the live account state (only a self-imposed cap is API-fixable; a disabled/unsettled account
 * is a billing problem we route to manual) and computes the blast radius — the other active
 * campaigns that will resume delivery — so the confirm step can surface it before consent.
 *
 * Per feedback_no_hard_blocks: the blast radius and the Meta floor surface as WARNINGS on the
 * card, never tool errors. Nothing hits Meta until the user approves.
 */

import { tool } from "ai";
import { z } from "zod";
import { formatMoney } from "@/lib/utils/money";
import { getAdAccountSpendingStatus, getCampaigns } from "@/services/meta/campaigns/read";
import { AWAITING_APPROVAL } from "./awaitingApproval";

// Whole units — a spend cap is discussed in round numbers, not cents.
// ⚠️ RETURNS A FORMATTED STRING, not a number: it used to hand back bare digits
// that four call sites prefixed with "$", which spelled a EUR account's cap in
// dollars. Every "$${dollars(...)}" below lost its prefix when this changed.

export function createSetAccountSpendCapTool(context) {
  const { hasCampaignContext, metaAccessToken, adAccountId, adCurrency = "USD" } = context || {};
  const dollars = (cents) => formatMoney(cents || 0, adCurrency, { precision: "whole" });

  return tool({
    description:
      "Raise or remove the AD-ACCOUNT spending limit (the total the whole account is allowed to " +
      "spend). Call this when the user wants to lift an account spend cap or give the account more " +
      "headroom. This is ACCOUNT-LEVEL — it lets every active campaign resume, not just the one in " +
      "view, so the confirm step surfaces which other campaigns will start spending. Nothing hits " +
      "Meta until the user approves.",
    inputSchema: z.object({
      remove_cap: z.boolean().optional().describe("True to remove the limit entirely"),
      new_cap_cents: z.number().int().positive().optional().describe("New account spending limit in cents (omit when remove_cap is true)"),
      current_campaign_id: z.string().optional().describe("Meta id of the campaign in view, so it's excluded from the blast-radius list"),
      reason: z.string().min(10).describe("Why, grounded in the situation"),
    }),
    execute: async ({ remove_cap, new_cap_cents, current_campaign_id, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({ error: "Open one of your campaigns first so I can pull up your account." });
      }
      if (!metaAccessToken || !adAccountId) {
        return JSON.stringify({ error: "Meta isn't connected, so I can't change the account spending limit." });
      }
      if (!remove_cap && (!Number.isInteger(new_cap_cents) || new_cap_cents <= 0)) {
        return JSON.stringify({ error: "Tell me the new limit as a dollar amount, or that you want to remove it entirely." });
      }

      // Only a self-imposed spend cap is fixable here. A disabled/unsettled account is a billing
      // problem the API can't solve — route to manual instead of proposing a change that won't hold.
      let account;
      try {
        account = await getAdAccountSpendingStatus(metaAccessToken, adAccountId);
      } catch {
        return JSON.stringify({ error: "I couldn't read your account status from Meta just now — try again in a moment." });
      }
      if (account.accountStatus !== "active") {
        return JSON.stringify({
          billing_issue: true,
          message:
            `Your account status is "${account.accountStatus}"${account.disableReason ? ` (${account.disableReason})` : ""}. ` +
            "That's a billing or account problem I can't fix by changing the spending limit — you'd resolve it in " +
            "Meta Ads Manager (add or update your payment method), then tell me and I'll re-check delivery.",
        });
      }

      const warnings = [];

      // Meta rejects a new limit below ~10% over what the account has already spent.
      if (!remove_cap && new_cap_cents < Math.ceil(account.amountSpent * 1.1)) {
        const floor = dollars(Math.ceil(account.amountSpent * 1.1));
        warnings.push({
          headline: `Meta needs the limit at about ${floor} or higher.`,
          text: `The account has already spent ${dollars(account.amountSpent)}. Meta rejects a new limit below roughly 10% over that, so set it to at least about ${floor}.`,
          source: "meta_documented",
          sources_cited: ["Meta Help Center"],
        });
      }

      // Blast radius: every ACTIVE campaign resumes delivery once the cap lifts.
      let others = [];
      try {
        const campaigns = await getCampaigns(metaAccessToken, adAccountId);
        others = (campaigns || [])
          .filter((c) => c.effectiveStatus === "ACTIVE" && c.id !== current_campaign_id)
          .map((c) => ({ name: c.name, daily_budget_cents: c.dailyBudget || null }));
      } catch {
        // Best-effort — still surface the account-level nature below even if the list fails.
      }
      const totalDaily = others.reduce((sum, c) => sum + (c.daily_budget_cents || 0), 0);
      warnings.push(
        others.length > 0
          ? {
              headline: `Account-level: ${others.length} other active campaign${others.length > 1 ? "s" : ""} will resume too.`,
              text:
                "Raising the limit resumes delivery on every active campaign, not just this one. Besides this campaign, these will start spending again: " +
                others.map((c) => `${c.name}${c.daily_budget_cents ? ` (${dollars(c.daily_budget_cents)}/day)` : ""}`).join(", ") +
                (totalDaily ? ` — about ${dollars(totalDaily)}/day beyond this one.` : ".") +
                " Pause any you don't want running before you approve.",
              source: "blot_design",
            }
          : {
              headline: "Account-level: this changes the limit for your whole account.",
              text: "This authorizes more spend across the entire account. Anything active will be able to deliver up to the new limit.",
              source: "blot_design",
            }
      );

      return JSON.stringify({
        status: AWAITING_APPROVAL,
        pending_action: {
          action: "campaign_action",
          payload: {
            action_type: "set_account_spend_cap",
            entity_type: "account",
            entity_id: adAccountId,
            entity_name: account.name || "Your ad account",
            remove_cap: !!remove_cap,
            new_cap_cents: remove_cap ? null : new_cap_cents,
            current_spend_cap_cents: account.spendCap,
            amount_spent_cents: account.amountSpent,
            other_active_campaigns: others,
            reason,
            warnings,
            is_proactive: false,
          },
          reason,
        },
      });
    },
  });
}
