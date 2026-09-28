/**
 * revise_goal — re-set what one result should cost, when the evidence under it has changed.
 *
 * ⚠️ THE GOAL IS THE ONE NUMBER NOTHING COULD MOVE AFTER THE BUILD, and everything is sized from
 * it: how many results the window buys, whether each angle reaches a callable count, what the
 * watch plan triggers on. An owner who says "my leads actually cost me $80 on my own ads" has just
 * handed Blot better evidence than the category benchmark the goal was set on, and until now Blot
 * could only say so.
 *
 * ⚠️ THE OWNER'S GOAL REPLACES BLOT'S, AND ONLY ON THEIR EXPLICIT WORD. Blot's goal is computed
 * (planGoal.js) and never moves on its own; this is the one door an owner's number comes through.
 * It rides in as `owner_goal_cents`, so the expected cost and every volume are still re-derived
 * from the market, and only the bar changes.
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
      "Set the owner's own goal cost per result — the GOAL in [WHAT THIS PLAN PROMISED]. Call it ONLY "
      + "when the owner explicitly asks for a different goal, or says yes to one you proposed. Never on "
      + "your own read of the data, and never for a margin, close rate or retention figure: those are "
      + "the side check, not the goal. The expected cost stays what the market says. On success, state "
      + "the new goal and the old one, from this result, never from memory.",
    inputSchema: z.object({
      goal_cost_per_result_cents: z.number().int().positive()
        .describe("What one result should now cost, in cents."),
      goal_cost_why: z.string().min(20)
        .describe("One or two plain sentences, in the owner's terms: what they asked for and why. The owner reads this."),
    }),
    execute: async ({ goal_cost_per_result_cents: cents, goal_cost_why: why }) => {
      const basis = "owner_stated";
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

      // ⚠️ The recorded strategy with ONLY the owner's goal added — the ads the owner approved
      // travel through untouched, and recordStrategy recomputes every figure from scratch.
      const strategy = { ...current.strategy, owner_goal_cents: cents };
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
        strategy: { ...(after?.strategy || strategy), goal_cost_why: why }, math: after?.math || null, versionN: result.version ?? null,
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
