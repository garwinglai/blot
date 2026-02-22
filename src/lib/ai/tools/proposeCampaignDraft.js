/**
 * propose_campaign_draft tool — Phase 1 structured draft with guardrails.
 * Handles daily vs total budget; returns draft_summary for approval card.
 */

import { tool } from "ai";
import { z } from "zod";
import { runGuardrails } from "@/lib/ads/guardrails";
import { getMinimumBudgets } from "@/services/meta";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { strategyEngine } from "@/lib/ads/strategy/strategyEngine";
import { buildCampaignStructure } from "@/lib/ads/draft/buildCampaignStructure";

const adSetSchema = z.object({
  name: z.string(),
  budget_cents: z.number().int().positive(),
  targeting: z.record(z.unknown()).optional(),
  optimization_event: z.string(),
});

const MAX_USER_AUDIENCES = 5;

const OBJECTIVE_LABELS = {
  OUTCOME_LEADS: "Leads",
  OUTCOME_SALES: "Sales",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_ENGAGEMENT: "Engagement",
  OUTCOME_AWARENESS: "Awareness",
};

export function createProposeCampaignDraftTool(context) {
  const { supabase, userId, conversationId, businessProfile } = context;

  return tool({
    description:
      "Propose a campaign draft. Call when user wants to run ads and you have objective + budget. " +
      "campaign_name: Derive from context (e.g. 'Product Launch - Sales', product name from brand kit). NEVER past dates. " +
      "Budget: daily → budget_type=daily, budget_total_cents (5000 = $50). Total → budget_type=total + campaign_duration_days. " +
      "Default: 1 ad set (Meta best practice—consolidate for faster learning). Overrides when user specifies. " +
      "user_requested_audiences: REPLACE ALL — when user specifies distinct audiences to test. E.g. 'Design Lovers and Pet Owners', 'cold and warm', 'retargeting plus prospecting'. Meta: multiple ad sets for genuinely different audiences (cold vs warm, products, funnel); consolidate when similar. " +
      "user_audience_overrides: CHANGE SPECIFIC — when user says 'change audience 2 to X' or 'change one audience to X'. Pass [{ index: 1, name: '...' }]. " +
      "user_preferred_audience_count: COUNT ONLY — when user says 'I want 2 audiences' pass 2; when 'only 1' pass 1. Default is 1. " +
      "Meta: leads/sales min $20/day (recommend $40). Call promptly—don't ask for product name when derivable.",
    inputSchema: z.object({
      objective: z.string(),
      campaign_name: z.string(),
      budget_total_cents: z.number().int().positive(),
      budget_type: z.enum(["daily", "total"]).default("daily"),
      campaign_duration_days: z.number().int().min(1).max(365).optional(),
      ad_sets: z.array(adSetSchema).min(0).max(5).optional().default([]),
      user_requested_audiences: z
        .array(z.string().min(1).max(80))
        .min(1)
        .max(MAX_USER_AUDIENCES)
        .optional(),
      user_audience_overrides: z
        .array(
          z.object({
            index: z.number().int().min(1).describe("1-based: 1 = first audience"),
            name: z.string().min(1).max(80),
          })
        )
        .min(1)
        .max(MAX_USER_AUDIENCES)
        .optional(),
      user_preferred_audience_count: z.number().int().min(1).max(MAX_USER_AUDIENCES).optional(),
      reason: z.string().optional(),
    }),
    execute: async (args) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Authentication required" });
      }

      let dailyBudgetCents = args.budget_total_cents;
      let budgetDisplay = `$${(args.budget_total_cents / 100).toFixed(0)}/day`;

      if (args.budget_type === "total" && args.campaign_duration_days) {
        dailyBudgetCents = Math.floor(args.budget_total_cents / args.campaign_duration_days);
        if (dailyBudgetCents < 100) {
          return JSON.stringify({
            error: `$${(args.budget_total_cents / 100).toFixed(0)} over ${args.campaign_duration_days} days = $${(dailyBudgetCents / 100).toFixed(2)}/day. Too low for Meta.`,
            suggestion: "Use fewer days or increase total budget.",
          });
        }
        budgetDisplay = `$${(args.budget_total_cents / 100).toFixed(0)} total over ${args.campaign_duration_days} days (~$${(dailyBudgetCents / 100).toFixed(0)}/day)`;
      }

      const { ad_sets: baseAdSets, reasoning: structureReasoning } = buildCampaignStructure({
        budgetCents: dailyBudgetCents,
        objective: args.objective,
        businessProfile: businessProfile || {},
      });

      let ad_sets = baseAdSets;
      let userOverrideSuggestion = null;
      const budget = `$${(dailyBudgetCents / 100).toFixed(0)}/day`;
      const optimizationEvent =
        args.objective === "OUTCOME_SALES" ? "OUTCOME_SALES" : args.objective || "OUTCOME_LEADS";

      // Priority 1: Full replace — user specified the complete set of audiences
      if (args.user_requested_audiences?.length > 0) {
        const userNames = args.user_requested_audiences.slice(0, MAX_USER_AUDIENCES);
        const budgetPer = Math.floor(dailyBudgetCents / userNames.length);

        ad_sets = userNames.map((name) => ({
          name: name.trim() || "Audience",
          budget_cents: budgetPer,
          targeting: {},
          optimization_event: optimizationEvent,
        }));

        const defaultCount = baseAdSets.length;
        const namesList = userNames.map((n) => `"${n}"`).join(", ");
        if (userNames.length > defaultCount) {
          const recText = defaultCount === 1 ? "1 consolidated ad set" : `${defaultCount} ad sets`;
          userOverrideSuggestion = `You requested ${namesList}. Meta recommends consolidating to ${recText} for faster learning. Your preference may reflect insights we don't have; proceed if that fits your strategy.`;
        } else if (userNames.length === defaultCount) {
          userOverrideSuggestion = `You chose ${namesList} instead of our broad recommendation. At ${budget}, broad typically learns fastest. Your segments may reflect audience insights we don't have; proceed if that fits your strategy.`;
        } else {
          userOverrideSuggestion = `You requested ${namesList}. Fewer audiences can speed up learning. Proceed if that fits your strategy.`;
        }
      }
      // Priority 2: Partial override — change only specific audience(s), keep count and structure
      else if (args.user_audience_overrides?.length > 0) {
        ad_sets = baseAdSets.map((as, i) => ({ ...as }));
        for (const override of args.user_audience_overrides) {
          const idx = override.index - 1; // 1-based to 0-based
          if (idx >= 0 && idx < ad_sets.length) {
            ad_sets[idx] = { ...ad_sets[idx], name: override.name.trim() || ad_sets[idx].name };
          }
        }
        const overridesList = args.user_audience_overrides
          .map((o) => `audience ${o.index} to "${o.name}"`)
          .join(", ");
        userOverrideSuggestion = `You changed ${overridesList}. Other audiences unchanged. At ${budget}, broad typically learns fastest—your segment may reflect audience insights we don't have; proceed if that fits your strategy.`;
      }
      // Priority 3: Count only — user wants fewer (or more) audiences, keep default names for surviving ones
      else if (args.user_preferred_audience_count != null) {
        const targetCount = Math.min(
          Math.max(1, args.user_preferred_audience_count),
          MAX_USER_AUDIENCES
        );
        const budgetPer = Math.floor(dailyBudgetCents / targetCount);

        if (targetCount <= baseAdSets.length) {
          ad_sets = baseAdSets.slice(0, targetCount).map((as) => ({
            ...as,
            budget_cents: budgetPer,
          }));
        } else {
          ad_sets = [];
          const singleName = "Broad audience — Let Meta find your best audience (recommended)";
          for (let i = 0; i < targetCount; i++) {
            ad_sets.push({
              name: targetCount === 1 ? singleName : `Broad audience ${i + 1} — Let Meta find your best audience (recommended)`,
              budget_cents: budgetPer,
              targeting: {},
              optimization_event: optimizationEvent,
            });
          }
        }
        const defaultCount = baseAdSets.length;
        if (targetCount < defaultCount) {
          userOverrideSuggestion = `You requested ${targetCount} audience(s). Fewer audiences can speed up learning at ${budget}. Proceed if that fits your strategy.`;
        } else if (targetCount > defaultCount) {
          const recText = defaultCount === 1 ? "1 consolidated ad set" : `${defaultCount} ad sets`;
          userOverrideSuggestion = `You requested ${targetCount} audience(s). Meta recommends ${recText} for faster learning. Your preference may reflect insights we don't have; proceed if that fits your strategy.`;
        }
      }

      const draft = {
        objective: args.objective,
        campaign_name: args.campaign_name,
        budget_total_cents: dailyBudgetCents,
        ad_sets,
        ads: [],
      };

      let metaMinimums = null;
      const { data: integration } = await supabase
        .from("user_integrations")
        .select("access_token, ad_account_id")
        .eq("user_id", userId)
        .eq("platform", "meta")
        .eq("is_active", true)
        .not("ad_account_id", "is", null)
        .maybeSingle();
      if (integration?.access_token && integration?.ad_account_id) {
        metaMinimums = await getMinimumBudgets(integration.access_token, integration.ad_account_id);
      }

      const budgetTier = getBudgetTier(dailyBudgetCents);
      const strategyPlan = strategyEngine(businessProfile || {}, dailyBudgetCents);
      const guardrailResult = runGuardrails(draft, { metaMinimums, budgetTier });
      if (!guardrailResult.pass) {
        return JSON.stringify({
          error: guardrailResult.error,
          suggestion: guardrailResult.suggestion,
        });
      }

      const metadata = {
        budget_type: args.budget_type,
        campaign_duration_days: args.campaign_duration_days,
        budget_display: budgetDisplay,
        budget_tier: budgetTier,
      };

      const { data: row, error } = await supabase
        .from("campaign_drafts")
        .insert({
          user_id: userId,
          conversation_id: conversationId || null,
          status: "review",
          objective: draft.objective,
          campaign_name: draft.campaign_name,
          budget_total_cents: draft.budget_total_cents,
          ad_sets: draft.ad_sets,
          ads: draft.ads,
          guardrail_results: {
            passed: true,
            results: guardrailResult.results,
            warnings: guardrailResult.warnings || [],
          },
          metadata,
        })
        .select("id")
        .single();

      if (error) {
        return JSON.stringify({ error: `Failed to save draft: ${error.message}` });
      }

      const strategySuggestions = [
        ...(strategyPlan.suggestions || []),
        ...(userOverrideSuggestion ? [userOverrideSuggestion] : []),
      ];

      const draftSummary = {
        campaign_name: draft.campaign_name,
        objective: OBJECTIVE_LABELS[args.objective] || args.objective,
        budget_display: budgetDisplay,
        budget_tier: budgetTier,
        campaign_duration_days: args.campaign_duration_days,
        ad_sets: draft.ad_sets.map((as) => ({ name: as.name, budget: `$${(as.budget_cents / 100).toFixed(0)}/day` })),
        warnings: guardrailResult.warnings || [],
        strategy_reasoning: structureReasoning || strategyPlan.reasoning,
        strategy_suggestions: strategySuggestions,
      };

      return JSON.stringify({
        draft_id: row.id,
        draft_summary: draftSummary,
        reason: args.reason,
      });
    },
  });
}
