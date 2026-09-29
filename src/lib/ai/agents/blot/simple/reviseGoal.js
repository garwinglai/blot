/**
 * revise_goal — PROPOSE a new goal cost per result, as a card the owner approves.
 *
 * ⚠️ IT WRITES NOTHING. A campaign's goal is Blot's call from the evidence (planGoal.js) and moves
 * only on the owner's explicit yes: this returns a `set_goal` card with the old goal, the new one and
 * what the window buys at each, and the card's Apply is what sets it (applyOwnerGoal). A goal change
 * is never silent.
 *
 * ⚠️ IT WORKS AFTER A READ TOO. When the data shows the goal was wrong, Blot proposes a new one here.
 * The old commitment is kept in `superseded`, so reads made against it still say what they graded.
 */

import { tool } from "ai";
import { z } from "zod";
import { readCommitment, currentSettings } from "@/lib/ads/plan/planCommitment";
import { projectResultsAtGoal } from "@/lib/ads/business/projectResultsAtGoal";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";

const out = (o) => JSON.stringify(o);
const NOUN = { LEADS: "lead", SALES: "sale", APP_PROMOTION: "install", TRAFFIC: "visit", ENGAGEMENT: "engagement" };

export function createReviseGoalTool(context) {
  const { supabase, userId, planId, conversationId } = context || {};

  return tool({
    description:
      "Propose a new goal cost per result — the GOAL in [WHAT THIS PLAN PROMISED]. It shows the owner a "
      + "card with the old goal, the new one and what the window buys at each; nothing changes until they "
      + "approve it. Use it when the owner asks for a different goal, or when their data shows the goal "
      + "was wrong. Never for a margin, close rate or retention figure: those are the side check, not the "
      + "goal. After it returns, say in a sentence what the card changes and why. Do not claim it is set.",
    inputSchema: z.object({
      goal_cost_per_result_cents: z.number().int().positive()
        .describe("The proposed goal cost per result, in cents."),
      goal_cost_why: z.string().min(20)
        .describe("One or two plain sentences on why: what the owner asked for, or what the data showed. The owner reads this on the card."),
    }),
    execute: async ({ goal_cost_per_result_cents: cents, goal_cost_why: why }) => {
      const productId = context?.mentionScope?.activeProductId || null;
      if (!supabase || !userId || !planId || !productId) return out({ proposed: false, error: "no_plan_context" });

      const { data: row } = await supabase
        .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", userId).maybeSingle();
      const pd = row?.plan_data || null;
      const c = readCommitment(pd);
      if (!c) return out({ proposed: false, error: "no_goal", say_to_user: "This campaign has no recorded goal to change." });
      if (c.goal_cost_per_result_cents === cents) return out({ proposed: false, error: "same_goal" });

      const now = currentSettings(pd);
      const results = (cost) => projectResultsAtGoal({
        dailyBudgetCents: now.daily_budget_cents, durationDays: now.duration_days, goalCostCents: cost,
      }).over_window;
      return out({
        proposed: true,
        pending_action: {
          action: "set_goal",
          payload: {
            plan_id: planId, conversation_id: conversationId || null, product_id: productId,
            was_cents: c.goal_cost_per_result_cents, goal_cents: cents, why,
            expected_cents: c.expected_cost_per_result_cents,
            results_was: results(c.goal_cost_per_result_cents), results_now: results(cents),
            window_days: now.duration_days, result_noun: NOUN[normalizeToBlotObjective(pd.objective)] || "result",
          },
        },
        say_to_user: "The card is on screen. Say in one or two sentences what it changes and why, and that nothing moves until they approve it.",
      });
    },
  });
}
