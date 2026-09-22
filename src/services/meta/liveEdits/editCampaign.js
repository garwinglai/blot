/**
 * Campaign settings changed on a campaign that already exists.
 *
 * ⚠️ ONLY THE FIELDS META ACTUALLY TAKES BACK. The objective, the buying type, the special ad
 * category declaration and the budget MODEL are fixed at creation, so they are not here and
 * the form does not offer them (lib/ads/meta/liveEditability is the one table both read).
 * Sending one anyway is the quiet kind of wrong: Meta returns 200 and changes nothing.
 *
 * ⚠️ EVERY WRITE IS READ BACK. updateCampaign already verifies a budget, because Meta
 * silently no-ops one on a budget-managed campaign. The same trap applies to the spend cap
 * and the bid strategy, so each one confirms what actually landed rather than trusting the
 * 200.
 */

import { updateCampaign } from "@/services/meta/campaigns/write";
import { getCampaign } from "@/services/meta/campaigns/read";
import { getAdSets } from "@/services/meta/adsets/read";
import { bulkUpdateAdSets } from "@/services/meta/adsets/write";
import { createBudgetSchedules } from "@/services/meta/budgetSchedules";
import { normalizeBudgetSchedules } from "@/lib/ads/plan/budgetSchedules";

const CAP_STRATEGIES = new Set(["COST_CAP", "LOWEST_COST_WITH_BID_CAP", "TARGET_COST"]);

/** Midday UTC, so a date never slides a day backwards in the owner's timezone. */
function atDay(date) {
  return date ? `${String(date).slice(0, 10)}T12:00:00+0000` : null;
}

export async function executeEditCampaign({ accessToken, entity_id, actionParams }) {
  const { edit } = actionParams || {};

  switch (edit) {
    case "name": {
      const name = String(actionParams.name || "").trim();
      if (!name) throw new Error("A campaign needs a name. Give it one and save again.");
      await updateCampaign(accessToken, entity_id, { name });
      const after = await getCampaign(accessToken, entity_id, { skipInsights: true });
      if (after?.name !== name) {
        throw new Error(`Meta accepted the rename but the campaign still reads "${after?.name}". Try again.`);
      }
      return { edit, name };
    }

    case "spend_cap": {
      // null is "no limit", which Meta stores as 0. Both are real answers, so an absent
      // value is a bug rather than a clear.
      const raw = actionParams.spend_cap_cents;
      const cents = raw == null ? null : Math.round(Number(raw));
      if (cents != null && !(cents > 0)) {
        throw new Error("A spending limit has to be more than zero. Clear the field to remove it instead.");
      }
      const before = await getCampaign(accessToken, entity_id);
      // Meta refuses a lifetime cap below what the campaign has ALREADY spent, and the
      // message it gives back is not one an owner can act on.
      const spent = Math.round(Number(before?.insights?.spend || 0));
      if (cents != null && spent > 0 && cents < spent) {
        throw new Error(
          `This campaign has already spent $${(spent / 100).toFixed(2)}, so Meta will not take a limit below that. Pick a higher number or remove the limit.`,
        );
      }
      await updateCampaign(accessToken, entity_id, { spendCapCents: cents });
      const after = await getCampaign(accessToken, entity_id, { skipInsights: true });
      const applied = after?.spendCap ? Math.round(Number(after.spendCap)) : null;
      if ((cents || 0) !== (applied || 0)) {
        throw new Error(
          `Meta accepted the change but the spending limit still shows ${applied ? `$${(applied / 100).toFixed(2)}` : "no limit"}. Change it in Ads Manager.`,
        );
      }
      return { edit, previous_spend_cap_cents: before?.spendCap ?? null, spend_cap_cents: applied };
    }

    case "bid_strategy": {
      const strategy = String(actionParams.bid_strategy || "").trim();
      if (!strategy) throw new Error("Pick a bid strategy.");
      const capCents = actionParams.bid_amount_cents == null ? null : Math.round(Number(actionParams.bid_amount_cents));
      if (CAP_STRATEGIES.has(strategy) && !(capCents > 0)) {
        throw new Error("A cap strategy needs an amount. Tell Meta the most it may pay per result.");
      }
      const before = await getCampaign(accessToken, entity_id, { skipInsights: true });
      await updateCampaign(accessToken, entity_id, {
        bidStrategy: strategy,
        bidAmount: CAP_STRATEGIES.has(strategy) ? capCents : null,
      });
      const after = await getCampaign(accessToken, entity_id, { skipInsights: true });
      if (after?.bidStrategy !== strategy) {
        throw new Error(`Meta accepted the change but the bid strategy still reads ${after?.bidStrategy || "unchanged"}. Change it in Ads Manager.`);
      }
      return { edit, previous_bid_strategy: before?.bidStrategy || null, bid_strategy: strategy, bid_amount_cents: capCents };
    }

    case "schedule": {
      /**
       * ⚠️ THE DATES LIVE ON THE AD SETS, NOT ON THE CAMPAIGN, AND THAT IS WHAT STOPS SPEND.
       * A campaign's stop_time is a label on the parent. Delivery ends when each AD SET's
       * end_time passes, so writing only the campaign would show an end date on this page
       * while the ads kept running and spending past it. The campaign is updated for
       * consistency and every ad set is updated because that is the change.
       *
       * ⚠️ ONLY THE END MOVES ON A CAMPAIGN THAT HAS STARTED. Meta refuses a start date in
       * the past, and the form locks the start for exactly that reason, so a payload that
       * carries one on a running campaign is dropped here rather than failing at the API.
       */
      const before = await getCampaign(accessToken, entity_id, { skipInsights: true });
      const started = before?.startTime ? new Date(before.startTime).getTime() <= Date.now() : false;
      const startTime = !started && actionParams.start_date ? atDay(actionParams.start_date) : null;
      const hasEnd = "end_date" in actionParams;
      const endTime = hasEnd ? atDay(actionParams.end_date) : null;

      if (!startTime && !hasEnd) {
        throw new Error("Nothing in that schedule can change on a campaign that has already started.");
      }
      if (endTime && endTime <= (startTime || before?.startTime || "")) {
        throw new Error("The end date has to come after the start date.");
      }

      const adSets = await getAdSets(accessToken, entity_id, { includeInsights: false });
      // Meta will not run a lifetime budget with no end date — that budget IS "this much,
      // by then" — so clearing one is refused here rather than half-applied at the API.
      if (hasEnd && !endTime && adSets.some((a) => a.lifetimeBudget)) {
        throw new Error("This campaign runs on a lifetime budget, which Meta requires an end date for. Pick a new end date instead of clearing it.");
      }

      await updateCampaign(accessToken, entity_id, {
        ...(startTime ? { startTime } : {}),
        // Meta clears a campaign's end with an empty stop_time.
        ...(hasEnd ? { endTime: endTime || "" } : {}),
      });
      const adSetUpdates = {
        ...(startTime ? { startTime } : {}),
        ...(hasEnd ? { endTime: endTime || "" } : {}),
      };
      const fanOut = await bulkUpdateAdSets(accessToken, adSets.map((a) => a.id), adSetUpdates);
      if (fanOut.failureCount > 0) {
        const failed = fanOut.results.filter((r) => !r.success);
        throw new Error(
          `The campaign's dates changed but ${failed.length} of its ${adSets.length} ad sets refused: ${failed[0].error}. Those ad sets keep their old dates, so fix them in Ads Manager or try again.`,
        );
      }
      return { edit, start_time: startTime, end_time: hasEnd ? endTime : undefined, ad_sets_updated: fanOut.successCount };
    }

    /**
     * Book one or more budget increases (Meta's high demand periods) on this object.
     *
     * ⚠️ ADD ONLY, BECAUSE THE EDGE IS CREATE-ONLY. Meta does not support update or delete on
     * budget_schedules, so this never tries to reconcile a list — it creates exactly the
     * periods it was handed and reports what landed. The editor shows periods already on
     * Meta as records for the same reason.
     */
    case "budget_schedules": {
      const rows = normalizeBudgetSchedules(actionParams.budget_schedules).filter((r) => !r.meta_id);
      if (!rows.length) throw new Error("There is nothing new to schedule.");
      const { created, failed } = await createBudgetSchedules(accessToken, entity_id, rows);
      if (!created.length) {
        throw new Error(`Meta refused the budget schedule: ${failed[0]?.error || "no reason given"}.`);
      }
      if (failed.length) {
        throw new Error(
          `${created.length} of ${rows.length} periods were booked. The rest were refused: ${failed[0].error}. Add them again or set them in Ads Manager.`,
        );
      }
      return { edit, created: created.length };
    }

    default:
      throw new Error(`Unsupported campaign edit: ${edit}`);
  }
}
