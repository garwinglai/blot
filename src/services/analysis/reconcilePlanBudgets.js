/**
 * Keep the plan's budgets honest against what Meta is actually running.
 *
 * Blot mirrors its OWN budget moves into plan_data (the scale action's drift sync).
 * A budget changed directly in Ads Manager has nothing doing that, so the plan goes
 * stale and every downstream read — break-even, pacing, "should we scale" — reasons
 * against a number that isn't running.
 *
 * ⚠️ THIS RUNS INSIDE THE ANALYSIS, NOT A CRON, AND THAT IS THE POINT. The analyzer
 * already fetched the live budget from Meta a moment ago, so reconciling here costs
 * no extra call and happens at the one moment the number actually matters. It also
 * resolves a contradiction the old arrangement fed the model: the same read handed
 * it the live budget in the facts and the plan's stale budget in the plan block.
 *
 * ⚠️ IT WORKS ON THE PLAN THE CALLER ALREADY HOLDS. The previous version queried
 * every pushed plan for a user and needed a budget map from the IMPORTING campaign
 * sync — which is why it had nowhere to live once the daily cron went. One plan, one
 * campaign, mutated in place so the caller can rebuild its summary from the corrected
 * object rather than re-reading it.
 *
 * Covers CBO (one campaign-level budget) and ABO (one per ad set). ABO was the old
 * version's documented gap, and it closes here for free: the analyzer's ad set read
 * carries each ad set's live budget.
 */

import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import {
  planCampaignBudgetCents,
  planAdSetBudgetCents,
  syncCampaignBudget,
  syncAdSetBudget,
} from "@/lib/ads/plan/planBudgetSync";

// Ignore sub-dollar differences (rounding / minor-unit noise); a real external edit
// moves the budget by whole dollars.
const DRIFT_MIN_CENTS = 100;
const dollars = (c) => `$${(c / 100).toFixed(2)}`;

/**
 * @param {object} adminClient
 * @param {object} args
 * @param {{id: string, plan_data: object}|null} args.planRow - the plan being read; mutated in place
 * @param {string} args.metaCampaignId
 * @param {object|null} args.campaignDetail   - fresh.campaignDetail (carries dailyBudget, in cents)
 * @param {Array|null} args.adSetSummaries    - fresh.adSetSummaries (each carries dailyBudget)
 * @returns {Promise<{ reconciled: number, changes: Array, persisted: boolean }>}
 */
export async function reconcilePlanBudgets(adminClient, { planRow, metaCampaignId, campaignDetail, adSetSummaries }) {
  const planData = planRow?.plan_data;
  const none = { reconciled: 0, changes: [], persisted: true };
  if (!planData || !metaCampaignId) return none;

  const changes = [];

  // CBO: the budget sits on the campaign.
  // ⚠️ REQUIRE A POSITIVE BUDGET. An ABO campaign reports null here (its budget lives
  // on the ad sets) and a campaign mid-edit can report 0 — neither is a real "changed
  // to $0", and treating one as such would wipe the plan's budget and poison every
  // downstream break-even and pacing read.
  const liveCampaign = campaignDetail?.dailyBudget;
  if (liveCampaign > 0) {
    const planned = planCampaignBudgetCents(planData, metaCampaignId);
    if (planned != null && Math.abs(planned - liveCampaign) >= DRIFT_MIN_CENTS) {
      if (syncCampaignBudget(planData, metaCampaignId, liveCampaign)) {
        changes.push({ level: "campaign", id: metaCampaignId, name: null, from: planned, to: liveCampaign });
      }
    }
  }

  // ABO: one budget per ad set.
  // ⚠️ The analyzer summarizes the first 10 ad sets only, so an 11th ad set's budget
  // is not reconciled. That is the analyzer's own horizon — it does not read past 10
  // either — rather than a limit chosen here.
  for (const as of adSetSummaries || []) {
    const id = as?.id ? String(as.id) : null;
    if (!id || !(as.dailyBudget > 0)) continue;
    const planned = planAdSetBudgetCents(planData, id);
    if (planned == null || Math.abs(planned - as.dailyBudget) < DRIFT_MIN_CENTS) continue;
    if (syncAdSetBudget(planData, id, as.dailyBudget)) {
      changes.push({ level: "adset", id, name: as.name || null, from: planned, to: as.dailyBudget });
    }
  }

  if (changes.length === 0) return none;

  // ⚠️ The in-memory plan is corrected either way. A failed write leaves the database
  // stale, but the object the caller is about to reason from now matches what Meta is
  // running, and that is strictly better than handing it back the old number.
  const { error } = await adminClient
    .from("campaign_plans")
    .update({ plan_data: planData })
    .eq("id", planRow.id);
  if (error) console.warn("[reconcilePlanBudgets] plan update failed:", error.message);

  for (const ch of changes) {
    try {
      await appendAuditEntry(adminClient, planRow.id, {
        action: "budget_changed_externally",
        entity_type: ch.level === "adset" ? "adset" : "campaign",
        entity_id: ch.id,
        reason: `Daily budget changed outside Blot from ${dollars(ch.from)} to ${dollars(ch.to)}. Plan updated to match what's running.`,
        trigger: "meta_drift",
        action_type: "reconcile",
        by: "meta",
      });
    } catch (err) {
      console.warn("[reconcilePlanBudgets] audit append failed:", err.message);
    }
  }

  return { reconciled: changes.length, changes, persisted: !error };
}
