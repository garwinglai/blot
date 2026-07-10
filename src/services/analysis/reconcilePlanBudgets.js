/**
 * Keep the plan honest against the real Meta budget.
 *
 * Blot mirrors its OWN budget changes into plan_data (the scale action's drift
 * sync). But a budget changed directly in Ads Manager would silently stale the
 * plan — and then every downstream read (break-even math, pacing, "should we
 * scale") reasons against a number that isn't running. This reconciles the plan's
 * CBO campaign budget to what Meta actually reports each daily sync, and records
 * the external change in the audit log so the history shows it wasn't Blot's move.
 *
 * CBO only for now: ABO budgets live on ad sets, and the campaign-level budget map
 * is null for them, so they're skipped (ad-set drift is a later pass). Best-effort
 * — never throws into the cron.
 */

import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { planCampaignBudgetCents, syncCampaignBudget } from "@/lib/ads/plan/planBudgetSync";

// Ignore sub-dollar differences (rounding / minor-unit noise); a real external
// edit moves the budget by whole dollars.
const DRIFT_MIN_CENTS = 100;
const dollars = (c) => `$${(c / 100).toFixed(2)}`;

/**
 * @param {object} adminClient
 * @param {string} userId
 * @param {Map<string, {daily_budget_cents:number|null}>} budgets - from syncMetaCampaignsToDb
 * @returns {Promise<{ reconciled: number }>}
 */
export async function reconcilePlanBudgets(adminClient, userId, budgets) {
  if (!budgets || budgets.size === 0) return { reconciled: 0 };

  const { data: plans } = await adminClient
    .from("campaign_plans")
    .select("id, plan_data")
    .eq("user_id", userId)
    .eq("status", "pushed");

  let reconciled = 0;
  let aboSkipped = 0; // ABO campaigns (budget on ad sets) — not reconcilable at campaign grain yet
  for (const plan of plans || []) {
    const planData = plan.plan_data;
    if (!planData) continue;

    const metaIds = (planData.campaigns || []).map((c) => c?.meta_campaign_id).filter(Boolean);
    const changes = [];
    for (const metaId of metaIds) {
      const live = budgets.get(metaId);
      // ABO campaigns carry no campaign-level budget (it lives on their ad sets), so live
      // daily_budget_cents is null — count them so the coverage gap is visible, not silent.
      if (live && live.daily_budget_cents == null) aboSkipped += 1;
      // CBO only. Require a positive budget: a 0 (a campaign mid-edit or between schedules) is
      // not a real "changed to $0" — treating it as one would wipe the plan's budget and
      // poison every downstream break-even / pacing read.
      if (!live || !(live.daily_budget_cents > 0)) continue;
      const planned = planCampaignBudgetCents(planData, metaId);
      if (planned == null) continue;
      if (Math.abs(planned - live.daily_budget_cents) >= DRIFT_MIN_CENTS) {
        syncCampaignBudget(planData, metaId, live.daily_budget_cents);
        changes.push({ metaId, from: planned, to: live.daily_budget_cents });
      }
    }
    if (changes.length === 0) continue;

    const { error } = await adminClient
      .from("campaign_plans")
      .update({ plan_data: planData })
      .eq("id", plan.id);
    if (error) {
      console.warn("[reconcilePlanBudgets] plan update failed:", error.message);
      continue;
    }

    for (const ch of changes) {
      try {
        await appendAuditEntry(adminClient, plan.id, {
          action: "budget_changed_externally",
          entity_type: "campaign",
          entity_id: ch.metaId,
          reason: `Daily budget changed outside Blot from ${dollars(ch.from)} to ${dollars(ch.to)}. Plan updated to match what's running.`,
          trigger: "meta_drift",
          action_type: "reconcile",
          by: "meta",
        });
      } catch (err) {
        console.warn("[reconcilePlanBudgets] audit append failed:", err.message);
      }
    }
    reconciled += changes.length;
  }

  if (aboSkipped > 0) {
    console.warn(`[reconcilePlanBudgets] ${aboSkipped} ABO campaign(s) skipped — ad-set-grain budget drift not yet reconciled for user ${userId}`);
  }
  return { reconciled, aboSkipped };
}
