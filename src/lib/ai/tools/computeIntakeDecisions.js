/**
 * compute_intake_decisions tool — runs playbook logic after all 4 intake questions are answered.
 * Computes campaign structure, targeting, creative mix, success metrics, etc. deterministically.
 * Stores decisions in conversation metadata and returns summary for the AI to present.
 */

import { tool } from "ai";
import { z } from "zod";
import { getBudgetTier, BUDGET_TIERS } from "@/lib/ads/business/tiers";
import { markIntakeComplete } from "@/lib/ads/business/intakeState";
import { recommendObjective } from "@/playbooks/objectivePlacementPlaybook";
import { getTierStrategy, getCreativeMixByTier, getRecommendedAngles, getCTAsForObjective } from "@/playbooks/campaignStrategyPlaybooks";
import { maxProductsForBudget } from "@/playbooks/productBudgetPlaybook";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";

/** Map user-facing goal text to internal goal key for recommendObjective. */
function inferGoalKey(goalText) {
  const lower = (goalText || "").toLowerCase();
  if (/sale|revenue|purchase|order|buy|shop|sell/.test(lower)) return "sales";
  if (/lead|sign.?up|email|subscribe|register|contact/.test(lower)) return "leads";
  if (/traffic|visit|click|website/.test(lower)) return "traffic";
  if (/brand|aware|reach|visibility|know/.test(lower)) return "awareness";
  if (/engage|like|comment|share|follow/.test(lower)) return "engagement";
  return "sales"; // default for ecommerce
}

export function createComputeIntakeDecisionsTool(context) {
  const { supabase, userId, conversationId, brandKit } = context;

  return tool({
    description:
      "Compute all campaign decisions from the 5 intake answers using playbook logic. " +
      "Call ONLY after all 5 intake questions (goal, budget, products, landing_page, margin) are answered. " +
      "Returns decisions summary for you to present to the user.",
    inputSchema: z.object({
      goal: z.string().describe("User's stated campaign goal"),
      total_budget_cents: z.number().int().positive().describe("Total budget in cents"),
      daily_budget_cents: z.number().int().positive().describe("Daily budget in cents"),
      duration_days: z.number().int().positive().describe("Campaign duration in days"),
      margin_percent: z.number().min(0).max(100).describe("Profit margin percentage"),
      product_count: z.number().int().min(0).optional().default(1),
      landing_page_url: z.string().optional().describe("Landing page URL if resolved"),
    }),
    execute: async (args) => {
      if (!supabase || !userId || !conversationId) {
        return JSON.stringify({ error: "Authentication required" });
      }

      // 1. Map goal → Meta objective
      const goalKey = inferGoalKey(args.goal);
      const aovCents = brandKit?.aov_cents || null;
      const objRec = recommendObjective({
        userGoal: goalKey,
        budgetCents: args.daily_budget_cents,
        aovCents,
        marginPct: args.margin_percent || null,
      });

      // 2. Budget tier
      const budgetTier = getBudgetTier(args.daily_budget_cents);
      const tierDef = BUDGET_TIERS[budgetTier];

      // 3. Campaign structure
      const tierStrategy = getTierStrategy(budgetTier);

      // 4. Creative mix
      const creativeMix = getCreativeMixByTier(budgetTier);

      // 5. Max products
      const maxProducts = maxProductsForBudget(args.daily_budget_cents, budgetTier);

      // 6. Recommended angles & CTAs
      const recommendedAngles = getRecommendedAngles(objRec.metaObjective);
      const ctas = getCTAsForObjective(objRec.metaObjective);

      // 7. Break-even metrics
      let breakEvenROAS = null;
      let breakEvenCPA = null;
      if (args.margin_percent > 0) {
        breakEvenROAS = Math.round(calculateBreakEvenROAS(args.margin_percent) * 10) / 10;
        if (aovCents && aovCents > 0) {
          breakEvenCPA = calculateBreakEvenCPA(aovCents, args.margin_percent);
        }
      }

      // 8. Budget adequacy
      const adequacy = getBudgetAdequacySuggestion({
        budgetCents: args.daily_budget_cents,
        budgetPeriod: "daily",
        objective: objRec.metaObjective,
      });

      // Assemble decisions
      const decisions = {
        objective: objRec.metaObjective,
        objectiveReason: objRec.userFacingReason || objRec.recommendationReason || null,
        budgetTier,
        campaignType: tierStrategy.campaignType,
        targeting: tierStrategy.targeting,
        maxAdSets: tierStrategy.maxAdSets,
        creativeMix,
        maxProducts,
        recommendedAngles,
        ctas: ctas.slice(0, creativeMix.ctas),
        refreshCadence: tierDef.refreshCadence,
        placements: "advantage_plus",
        bidStrategy: "lowest_cost",
        breakEvenROAS,
        breakEvenCPA,
        budgetAdequate: adequacy.adequate,
        budgetAdequacyMessage: adequacy.message || null,
        landingPageUrl: args.landing_page_url || brandKit?.website_url || null,
        totalBudgetCents: args.total_budget_cents,
        dailyBudgetCents: args.daily_budget_cents,
        durationDays: args.duration_days,
        marginPercent: args.margin_percent,
      };

      // Persist to conversation metadata
      const { data: conv } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", conversationId)
        .eq("user_id", userId)
        .single();

      const meta = conv?.metadata || {};
      const updatedIntake = markIntakeComplete(meta.intake_state || {}, decisions);

      await supabase
        .from("conversations")
        .update({
          metadata: { ...meta, intake_state: updatedIntake },
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversationId)
        .eq("user_id", userId);

      // Build human-readable summary for AI to present
      const dailyDisplay = `$${(args.daily_budget_cents / 100).toFixed(0)}/day`;
      const totalDisplay = `$${(args.total_budget_cents / 100).toFixed(0)}`;
      const summary = {
        objective: objRec.metaObjective.replace("OUTCOME_", ""),
        budget: `${totalDisplay} total (${dailyDisplay} × ${args.duration_days} days)`,
        tier: budgetTier.replace("_", " "),
        structure: `${tierStrategy.campaignType} campaign, ${tierStrategy.maxAdSets} ad set, ${tierStrategy.targeting} targeting`,
        creatives: `${tierDef.creatives.min}-${tierDef.creatives.max} creatives, refresh ${tierDef.refreshCadence}`,
        angles: recommendedAngles.join(", "),
        maxProducts,
        breakEvenROAS,
        breakEvenCPA: breakEvenCPA ? `$${(breakEvenCPA / 100).toFixed(2)}` : null,
        budgetWarning: adequacy.adequate ? null : adequacy.message,
      };

      return JSON.stringify({
        intake_decisions: decisions,
        summary,
        display_text: "Campaign strategy computed. Here's what I recommend.",
      });
    },
  });
}
