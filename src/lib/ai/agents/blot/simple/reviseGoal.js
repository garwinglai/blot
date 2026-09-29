/**
 * revise_goal — PROPOSE a new goal cost per result, as a card the owner approves.
 *
 * ⚠️ IT WRITES NOTHING. A campaign's goal is Blot's call from the evidence (planGoal.js) and moves
 * only on the owner's explicit yes: this returns a `set_goal` card with the old goal, the new one and
 * what the window buys at each, and the card's Apply is what sets it (applyOwnerGoal). A goal change
 * is never silent.
 *
 * ⚠️ TWO WAYS IN. The owner names a goal (`goal_cost_per_result_cents`), or what a result is WORTH
 * changed (a close rate, lead value, price or margin they gave) and `reprice` re-derives Blot's goal
 * from that, dry-running the strategy so the card shows the goal it would get. On leads that is how
 * a close rate moves the goal to where the leads pay for themselves.
 *
 * ⚠️ IT WORKS AFTER A READ TOO. When the data shows the goal was wrong, Blot proposes a new one here.
 * The old commitment is kept in `superseded`, so reads made against it still say what they graded.
 */

import { tool } from "ai";
import { z } from "zod";
import { readCommitment, currentSettings } from "@/lib/ads/plan/planCommitment";
import { projectResultsAtGoal, resultsPerCost } from "@/lib/ads/business/projectResultsAtGoal";
import { resultUnit } from "@/lib/ads/plan/readPlanNumbers";
import { recordStrategy } from "@/lib/ads/campaignFlow/strategy/recordStrategy";
import { readStrategyRecord, currentStrategy } from "@/lib/ads/campaignFlow/strategy/strategyRecord";

const out = (o) => JSON.stringify(o);

export function createReviseGoalTool(context) {
  const { supabase, userId, planId, conversationId, conversation } = context || {};

  return tool({
    description:
      "Propose a new goal cost per result — the GOAL in [WHAT THIS PLAN PROMISED]. It shows the owner a "
      + "card with the old goal, the new one and what the window buys at each; nothing changes until they "
      + "approve it. Use it when the owner asks for a different goal, or when their data shows the goal "
      + "was wrong: pass the figure. When what a result is WORTH changed instead (they gave a close rate, "
      + "lead value, price or margin), pass reprice: true and no figure: the goal is re-derived so the results "
      + "pay for themselves where the market allows. After it returns, say in a sentence what the card "
      + "changes and why. Do not claim it is set.",
    inputSchema: z.object({
      goal_cost_per_result_cents: z.number().positive().nullable()
        .describe("The goal the owner asked for, in cents. Under a dollar it can be a fraction of a cent (3.5 for $0.035). Null with reprice."),
      reprice: z.boolean()
        .describe("True to re-derive the goal from what a result is now worth (a close rate, lead value, price or margin they gave)."),
      goal_cost_why: z.string().min(20)
        .describe("One or two plain sentences on why: what the owner asked for, or what the data showed. The owner reads this on the card."),
    }),
    execute: async ({ goal_cost_per_result_cents: asked, reprice = false, goal_cost_why: why }) => {
      const productId = context?.mentionScope?.activeProductId || null;
      if (!supabase || !userId || !planId || !productId) return out({ proposed: false, error: "no_plan_context" });

      const { data: row } = await supabase
        .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", userId).maybeSingle();
      const pd = row?.plan_data || null;
      const c = readCommitment(pd);
      if (!c) return out({ proposed: false, error: "no_goal", say_to_user: "This campaign has no recorded goal to change." });
      // What the goal would be: the owner's figure, or Blot's re-derived from the plan's evidence as it
      // stands, priced without saving anything.
      let cents = asked;
      let priced = null;
      if (reprice) {
        const current = currentStrategy(readStrategyRecord(conversation, { productId }));
        if (!current?.strategy) return out({ proposed: false, error: "no_strategy" });
        const dry = await recordStrategy({
          supabase, userId, conversationId, conversation, productId, persist: false,
          strategy: { ...current.strategy, owner_goal_cents: null },
          industry: context?.brandKit?.industry || null, currency: context?.adCurrency || "USD",
        });
        if (!dry.dry_run) return out({ proposed: false, fix_these: dry.fix_these });
        priced = dry.math?.plan_goal || null;
        cents = dry.math?.goal_cost_cents || null;
      }
      if (!(cents > 0)) return out({ proposed: false, error: "no_goal_figure" });
      if (c.goal_cost_per_result_cents === cents) {
        return out({ proposed: false, error: "same_goal", say_to_user: reprice ? "At what a result is now worth, the goal already stands. Say so in a line." : undefined });
      }

      const now = currentSettings(pd);
      const results = (cost) => projectResultsAtGoal({
        dailyBudgetCents: now.daily_budget_cents, durationDays: now.duration_days, goalCostCents: cost,
        resultsPer: resultsPerCost(pd.objective),
      }).over_window;
      const unit = resultUnit(pd.objective);
      return out({
        proposed: true,
        pending_action: {
          action: "set_goal",
          payload: {
            plan_id: planId, conversation_id: conversationId || null, product_id: productId,
            was_cents: c.goal_cost_per_result_cents, goal_cents: cents, why, reprice,
            // When the new goal is break-even below what the market has shown, both travel.
            realistic_cents: priced?.goal?.realistic?.cost_per_result_cents ?? null,
            expected_cents: c.expected_cost_per_result_cents,
            results_was: results(c.goal_cost_per_result_cents), results_now: results(cents),
            window_days: now.duration_days, result_noun: unit.noun, result_plural: unit.plural,
          },
        },
        say_to_user: "The card is on screen. Say in one or two sentences what it changes and why, and that nothing moves until they approve it.",
      });
    },
  });
}
