/**
 * revise_goal — re-set what one result should cost, when the evidence under it has changed.
 *
 * ⚠️ THE GOAL IS THE ONE NUMBER NOTHING COULD MOVE AFTER THE BUILD, and everything is sized from
 * it: how many results the window buys, whether each angle reaches a callable count, what the
 * watch plan triggers on. An owner who says "my leads actually cost me $80 on my own ads" has just
 * handed Blot better evidence than the category benchmark the goal was set on, and until now Blot
 * could only say so.
 *
 * ⚠️ IT IS NOT success_metrics.target_cpa_cents, WHICH propose_plan_edit CAN ALREADY CHANGE AND
 * WHICH IS A DIFFERENT NUMBER. The analyzer grades against the commitment's goal; a plan whose
 * target moved and whose commitment did not is a campaign being marked against a bar nobody
 * changed. See planCommitment's header for the four-costs-per-result receipt.
 *
 * ⚠️ AND IT IS PRE-SPEND ONLY. Once a read has graded the campaign against this goal, the bar
 * stays where Blot put it — a bar that drifts with the data is one Blot can never miss, and owning
 * a miss out loud is the thing that earns an owner's trust. Before anything has been graded there
 * is no call to own, so a goal resting on evidence the owner has since beaten should be re-set.
 *
 * ⚠️ NOTHING IS PATCHED. It re-runs the WHOLE strategy through recordStrategy — which re-prices it,
 * re-checks it against the research (checkStrategy refuses a basis whose evidence does not exist)
 * and recomputes every derived figure — then mints a new commitment that supersedes the old one.
 * The strategy object is the RECORDED one with only the goal fields replaced, so the ads the owner
 * approved travel through untouched.
 */

import { tool } from "ai";
import { z } from "zod";
import { recordStrategy } from "@/lib/ads/campaignFlow/strategy/recordStrategy";
import { readStrategyRecord, currentStrategy } from "@/lib/ads/campaignFlow/strategy/strategyRecord";
import { buildCommitment, withCommitment, currentSettings } from "@/lib/ads/plan/planCommitment";
import { readLivingState } from "@/lib/ads/plan/livingState";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

const out = (o) => JSON.stringify(o);

export function createReviseGoalTool(context) {
  const { supabase, userId, planId, conversationId, conversation } = context || {};

  return tool({
    description:
      "Re-set what one result should cost — the GOAL in [WHAT THIS PLAN PROMISED], not the campaign "
      + "objective and not success_metrics.target_cpa_cents. Call it ONLY when the owner has given "
      + "evidence that beats what the goal currently rests on: their own measured cost per result, or "
      + "real delivery from their account. A margin, close rate or retention figure does NOT move the "
      + "goal — those move break-even, which is a different number. Ask the owner first and call this "
      + "on their yes: re-setting re-sizes how many results the window buys and whether each side "
      + "reaches a call. `goal_cost_basis` must name evidence that actually exists or the call is "
      + "refused and tells you why. On success, state the new goal, what it rests on, and what the "
      + "re-sized numbers are — all from this result, never from memory.",
    inputSchema: z.object({
      goal_cost_per_result_cents: z.number().int().positive()
        .describe("What one result should now cost, in cents."),
      goal_cost_basis: z.enum(["account_delivery", "past_campaigns", "category_estimate", "owner_stated"])
        .describe("The evidence it rests on. `owner_stated` is the owner's own measured cost per result."),
      goal_cost_why: z.string().min(20)
        .describe("One or two plain sentences: what the evidence is, and why it beats what the goal rested on before. The owner reads this."),
    }),
    execute: async ({ goal_cost_per_result_cents: cents, goal_cost_basis: basis, goal_cost_why: why }) => {
      const productId = context?.mentionScope?.activeProductId || null;
      if (!supabase || !userId || !planId || !productId) return out({ revised: false, error: "no_plan_context" });

      const record = readStrategyRecord(conversation, { productId });
      const current = currentStrategy(record);
      if (!current?.strategy) {
        return out({ revised: false, error: "no_strategy", say_to_user: "There is no recorded strategy for this campaign, so there is no goal to re-set." });
      }

      const { data: row } = await supabase
        .from("campaign_plans").select("plan_data, status").eq("id", planId).eq("user_id", userId).maybeSingle();
      if (!row) return out({ revised: false, error: "plan_not_found" });

      /**
       * Graded already: the bar stays, and the miss is Blot's to own.
       *
       * ⚠️ THE SIGNAL IS THE ANALYSIS COUNT, NOT THE PRESENCE OF living_state. Every plan is born
       * with one — `seedLivingState` writes it at build with `updated_by: "plan_build"` and
       * `analysis_count: 0`, which is true of all 15 plans on record. Gating on its existence made
       * this tool refuse 100% of the time, and only a live run found it: the owner asked for the
       * re-set, Blot called the tool, and it answered "already graded" about a draft that had never
       * been read.
       */
      if ((readLivingState(row.plan_data)?.analysis_count || 0) > 0) {
        return out({
          revised: false, error: "already_graded",
          say_to_user: "This campaign has already been read against the goal it launched with, so the goal stays where it is. "
            + "Say plainly that you will not move a bar you are being measured on, and treat their figure as what the NEXT read weighs against it.",
        });
      }

      // ⚠️ The recorded strategy with ONLY the goal fields replaced — the ads the owner approved
      // travel through untouched, and recordStrategy recomputes every figure from scratch.
      const strategy = { ...current.strategy, goal_cost_per_result_cents: cents, goal_cost_basis: basis, goal_cost_why: why };
      const priorGoal = current.strategy.goal_cost_per_result_cents ?? null;
      const result = await recordStrategy({
        supabase, userId, conversationId, conversation, productId, strategy,
        industry: context?.brandKit?.industry || null, currency: context?.adCurrency || "USD",
      });
      if (!result.recorded) return out({ revised: false, fix_these: result.fix_these });

      const after = currentStrategy(readStrategyRecord(context.conversation, { productId }));
      const planData = row.plan_data || {};
      const { adCount, angleCount } = getAdAndAngleCounts(planData) || {};
      /**
       * ⚠️ BASELINED ON THE PLAN AS IT STANDS, WHICH IS WHY THIS NEEDS NO SETTINGS CHANGE ALONGSIDE
       * IT. The commitment's `settings` is what the promise was sized on; recording today's plan
       * means repriceCommitment reports no drift on a campaign nobody has touched. A budget change
       * is a separate approval through propose_plan_edit, and that read handles it.
       */
      const commitment = buildCommitment({
        strategy, math: after?.math || null, versionN: result.version ?? null,
        nowIso: new Date().toISOString(),
        builtSettings: currentSettings(planData, { adCount, angleCount }),
      });
      const next = withCommitment(planData, commitment);
      if (!commitment || next === planData) return out({ revised: false, error: "commitment_unchanged" });

      const { error: writeError } = await supabase
        .from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", userId);
      if (writeError) return out({ revised: false, error: "write_failed" });
      await appendAuditEntry(supabase, planId, {
        action: "goal_revised", by: "blot",
        reason: `Goal per result ${priorGoal ?? "unset"} to ${cents} cents, resting on ${basis}. ${why}`,
      }).catch(() => null);

      return out({
        revised: true,
        goal_cost_per_result_cents: cents,
        was_cents: priorGoal,
        goal_cost_basis: basis,
        numbers: result.numbers,
        tradeoffs: result.tradeoffs,
        say_to_user:
          "The goal is re-set and everything under it re-sized. Tell them the new cost per result, what it now rests on, "
          + "and how the window's numbers moved — from `numbers`, never from memory. The old promise is kept alongside it, "
          + "so a later read can see the campaign was re-planned rather than quietly re-scored.",
      });
    },
  });
}
