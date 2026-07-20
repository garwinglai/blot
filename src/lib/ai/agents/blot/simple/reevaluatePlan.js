/**
 * reevaluate_plan tool — the grounded re-strategize step for a MANUAL plan edit.
 *
 * When the user changes a strategic field in the brief UI, the client fires a
 * hidden Blot turn that calls this tool. It re-runs the adaptive strategist
 * against the CURRENT (already-edited) plan and returns Blot's grounded read:
 * soundness warnings, actionable recommendations (raise budget / switch
 * objective), and the applyable follow-on changes. When there are applyable
 * follow-ons it also attaches an update_plan approval card. Blot narrates the
 * read in its own voice; the card lets the user approve the follow-ons.
 *
 * The user's own edit is already applied — this only proposes what to do ON TOP.
 */

import { tool } from "ai";
import { z } from "zod";
import { runRethink } from "@/lib/ads/business/restrategizeOnEdit";
import { rethinkSuggestionToApply } from "@/lib/ads/business/restrategizeDiff";
import { getAdSetsFromPlan } from "@/lib/ads/draft";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { toDailyCents } from "@/lib/utils/budget";

/** The current plan's grounded facts Blot must narrate FROM (never the lifetime mirror). */
function currentPlanFacts(plan) {
  const duration = plan.schedule?.duration_days || 14;
  const dailyCents =
    plan.daily_budget_cents || toDailyCents(plan.budget_cents || 0, plan.budget_period || "daily", duration);
  const budgetLevel = plan.campaigns?.[0]?.budget_level || plan.budget_level || "campaign";
  return {
    daily_budget_usd: Math.round(dailyCents / 100),
    duration_days: duration,
    objective: String(plan.objective || "SALES").replace("OUTCOME_", ""),
    budget_control: budgetLevel === "adset" ? "ABO" : "CBO",
    bid_strategy: plan.campaigns?.[0]?.bid_strategy || plan.bid_strategy || null,
    lead_destination: plan.lead_conversion_location || null,
  };
}

function buildSnapshot(plan) {
  return {
    optimization_event: plan.optimization_event ?? getAdSetsFromPlan(plan)[0]?.optimization_event ?? null,
    test_ads: getAdAndAngleCounts(plan).adCount,
    set_ad_set_count: getAdSetsFromPlan(plan).length,
  };
}

export function createReevaluatePlanTool(context) {
  const { plan, planId, supabase, userId, conversationId } = context || {};

  return tool({
    description:
      "Re-check the current plan's strategy after the user edited a field in the plan UI. Call this ONCE at " +
      "the start of a plan re-evaluation turn, before saying anything. It re-runs the strategist against the " +
      "plan as it now stands and returns your grounded read: soundness warnings, recommendations (raise the " +
      "daily budget to $X, or switch to a cheaper objective), and applyable follow-on changes. When there are " +
      "applyable follow-ons it also puts up an approval card. After it returns: tell the user your read in " +
      "plain language, lead with whether the plan is still sound, and if it returned recommendations with no " +
      "card, state them plainly. If `objective_advisory` is set, the edit is a MIS-FIT (e.g. a Leads " +
      "objective on an ecommerce product): LEAD with recommending they revert that change, explain why in one " +
      "or two lines, and ask if they want you to line the revert up — do NOT propose optimizing within the " +
      "mis-fit. Compare `current_plan` to `strategist_view` and flag any mismatch that matters (e.g. they're on " +
      "ABO but you'd use CBO to pool signal for a test). GROUND every number on `current_plan` and this tool's " +
      "own figures: the budget is `current_plan.daily_budget_usd` PER DAY. Never restate the plan's lifetime " +
      "total as a daily number. Do not invent numbers — use only what this returns.",
    inputSchema: z.object({}),
    execute: async () => {
      if (!plan || !planId || !supabase || !userId || !conversationId) {
        return JSON.stringify({ reevaluation: { error: "no_plan_context" } });
      }
      const r = await runRethink({ supabase, userId, conversationId, planData: plan });
      if (!r.ok) {
        return JSON.stringify({ reevaluation: { still_sound: true, note: r.reason } });
      }

      const changes = (r.suggestions || [])
        .map((s) => rethinkSuggestionToApply(s))
        .filter(Boolean);
      const recs = r.recommendations || {};
      const warnings = r.warnings || [];
      const advisory = r.strategist?.objective_advisory || null;
      const stillSound =
        !advisory &&
        changes.length === 0 &&
        warnings.length === 0 &&
        !recs.budgetCents &&
        !recs.objective;

      // Mis-fit edit (e.g. Leads on an ecom product): the strategist honored the
      // user's objective but flagged it as wrong. Optimizing WITHIN that setup
      // (the follow-on card) would contradict Blot's advice to revert — so
      // suppress the card. Blot leads with the reconsider-the-edit recommendation
      // and asks; if the user keeps it, the next turn proposes the within-plan
      // changes via propose_plan_edit.
      let pending_action = null;
      if (!advisory && changes.length > 0) {
        pending_action = {
          action: "update_plan",
          payload: {
            plan_id: planId,
            changes,
            summary: "Follow-on changes from your edit",
            evaluation: { reasoning: r.bet || "" },
            plan_snapshot: buildSnapshot(plan),
            rethink: { warnings },
          },
          reason: r.bet || "",
        };
      }

      return JSON.stringify({
        reevaluation: {
          current_plan: currentPlanFacts(plan),
          // What the strategist would do — compare to current_plan to spot a
          // mis-fit. objective_advisory set = the current objective conflicts
          // with the business; lead with recommending a revert.
          strategist_view: r.strategist || {},
          objective_advisory: advisory,
          still_sound: stillSound,
          warnings,
          recommendations: {
            ...(recs.budgetCents ? { raise_daily_budget_to_usd: Math.round(recs.budgetCents / 100) } : {}),
            ...(recs.objective ? { switch_objective_to: recs.objective } : {}),
          },
          follow_ons: (r.suggestions || []).map((s) => ({
            field: s.field,
            from: s.from,
            to: s.to,
            reason: s.reason,
          })),
          has_card: !!pending_action,
        },
        ...(pending_action ? { pending_action } : {}),
      });
    },
  });
}
