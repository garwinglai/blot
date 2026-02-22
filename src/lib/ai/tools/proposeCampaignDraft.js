/**
 * propose_campaign_draft tool — Phase 1 structured draft with guardrails.
 * Handles daily vs total budget; returns draft_summary for approval card.
 */

import { tool } from "ai";
import { z } from "zod";
import { runGuardrails } from "@/lib/ads/guardrails";
import { getMinimumBudgets } from "@/services/meta";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { getProductCountSuggestion } from "@/playbooks/productBudgetPlaybook";
import {
  recommendObjective,
  getInsistProceedMessage,
  DEFAULT_CPL_CENTS,
} from "@/playbooks/objectivePlacementPlaybook";
import {
  getRecommendedAdConcepts,
  getCreativeMixByTier,
} from "@/playbooks/ecommerceStrategyPlaybooks";
import { strategyEngine } from "@/lib/ads/strategy/strategyEngine";
import { buildCampaignStructure } from "@/lib/ads/draft/buildCampaignStructure";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";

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
  const { supabase, userId, conversationId, businessProfile, requestImageUrls } = context;

  return tool({
    description:
      "Propose a campaign draft. Call when user wants to run ads and you have budget. Use objective OUTCOME_LEADS when user hasn't specified a goal. " +
      "campaign_name: Derive from context (e.g. 'Product Launch - Sales', product name from brand kit). NEVER past dates. " +
      "Budget: daily → budget_type=daily, budget_total_cents (5000 = $50). Total → budget_type=total + campaign_duration_days. " +
      "Default: 1 ad set (Meta best practice—consolidate for faster learning). Overrides when user specifies. " +
      "user_requested_audiences: REPLACE ALL — when user specifies distinct audiences to test. E.g. 'Design Lovers and Pet Owners', 'cold and warm', 'retargeting plus prospecting'. Meta: multiple ad sets for genuinely different audiences (cold vs warm, products, funnel); consolidate when similar. " +
      "user_audience_overrides: CHANGE SPECIFIC — when user says 'change audience 2 to X' or 'change one audience to X'. Pass [{ index: 1, name: '...' }]. " +
      "user_preferred_audience_count: COUNT ONLY — when user says 'I want 2 audiences' pass 2; when 'only 1' pass 1. Default is 1. " +
      "user_insists_on_objective: Pass true when user explicitly wants their chosen objective despite our budget-based recommendation—we honor it and surface the truth above the card. " +
      "Meta: leads/sales min $20/day (recommend $40). Call promptly—don't ask for product name when derivable.",
    inputSchema: z.object({
      objective: z.string().optional().default("OUTCOME_LEADS"),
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
      user_insists_on_objective: z.boolean().optional().describe("Pass true when user explicitly wants their chosen objective despite our recommendation—e.g. 'use sales anyway', 'keep leads' when we recommend Traffic."),
      reason: z.string().optional(),
    }),
    execute: async (args) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Authentication required" });
      }

      if (args.objective === "OUTCOME_APP_PROMOTION") {
        return JSON.stringify({
          error: "We don't support app campaigns right now, but we will in the future. In the meantime, you can run campaigns for sales, leads, traffic, awareness, or engagement.",
          suggestion: "Try sales, leads, traffic, awareness, or engagement instead.",
        });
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

      // Objective placement: playbook may recommend different objective when budget can't support 50 events
      let effectiveObjective = args.objective;
      let objectivePlacementReason = null;
      let objectiveOverrideSuggestion = null;
      let shouldAskAovMargin = false;
      if (args.objective === "OUTCOME_SALES" || args.objective === "OUTCOME_LEADS") {
        const userGoal = args.objective === "OUTCOME_SALES" ? "sales" : "leads";
        const rec = recommendObjective({
          userGoal,
          budgetCents: dailyBudgetCents,
          aovCents: businessProfile?.AOV,
          marginPct: businessProfile?.grossMarginPercent,
          cplCents: DEFAULT_CPL_CENTS,
        });
        if (rec.metaObjective !== args.objective && args.user_insists_on_objective) {
          effectiveObjective = args.objective;
          objectiveOverrideSuggestion = getInsistProceedMessage(rec, args.objective, budgetDisplay);
        } else if (rec.metaObjective !== args.objective) {
          effectiveObjective = rec.metaObjective;
          objectivePlacementReason = rec.userFacingReason ?? null;
          shouldAskAovMargin = rec.shouldAskAovMargin ?? false;
        } else {
          effectiveObjective = rec.metaObjective;
          objectivePlacementReason = rec.userFacingReason ?? null;
          shouldAskAovMargin = rec.shouldAskAovMargin ?? false;
          if (args.user_insists_on_objective && rec.insistProceedMessage) {
            objectiveOverrideSuggestion = rec.insistProceedMessage;
          }
        }
      }

      const { ad_sets: baseAdSets, reasoning: structureReasoning } = buildCampaignStructure({
        budgetCents: dailyBudgetCents,
        objective: effectiveObjective,
        businessProfile: businessProfile || {},
      });

      let ad_sets = baseAdSets;
      let userOverrideSuggestion = null;
      const budget = `$${(dailyBudgetCents / 100).toFixed(0)}/day`;
      const optimizationEvent =
        effectiveObjective === "OUTCOME_SALES" ? "OUTCOME_SALES" : effectiveObjective || "OUTCOME_LEADS";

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
        objective: effectiveObjective,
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
      const productCount = requestImageUrls?.length ?? 0;
      const productSuggestion = getProductCountSuggestion({
        productCount,
        budgetCents: dailyBudgetCents,
        tier: budgetTier,
      });
      if (productSuggestion.message) {
        return JSON.stringify({
          prompt_for_choice: "product_selection",
          image_urls: requestImageUrls || [],
          recommended: productSuggestion.recommended,
          message: productSuggestion.message,
          display_text: `Select which images to use (recommended: 1–${productSuggestion.recommended})`,
        });
      }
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
        ...(businessProfile?.breakEvenROAS != null && { break_even_roas: businessProfile.breakEvenROAS }),
        ...(businessProfile?.breakEvenCPA != null && { break_even_cpa: businessProfile.breakEvenCPA }),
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

      const aovAskSuggestion = shouldAskAovMargin
        ? "What's your average order value and profit margin? This helps us track and improve your campaigns over time."
        : null;

      const budgetAdequacy = getBudgetAdequacySuggestion({
        budgetCents: dailyBudgetCents,
        budgetPeriod: args.budget_type,
        objective: effectiveObjective,
      });

      const strategySuggestions = [
        ...(strategyPlan.suggestions || []),
        ...(productSuggestion.message ? [productSuggestion.message] : []),
        ...(objectiveOverrideSuggestion ? [objectiveOverrideSuggestion] : []),
        ...(userOverrideSuggestion ? [userOverrideSuggestion] : []),
        ...(aovAskSuggestion ? [aovAskSuggestion] : []),
      ];

      const recommendedAds = getRecommendedAdConcepts({
        objective: effectiveObjective,
        isColdStart: businessProfile?.isColdStart === true,
        tier: budgetTier,
      });
      const creativeMix = getCreativeMixByTier(budgetTier);
      const adsToTestCount = Math.min((creativeMix.hooks ?? 2) * 2, 6);
      const TIER_LABELS = { tier_0: "Micro", tier_1: "Starter", tier_2: "Growth", tier_3: "Scale" };
      const tierLabel = TIER_LABELS[budgetTier] ?? "your";
      const adsToTestReason =
        `We chose ${adsToTestCount} ad variations because at your ${tierLabel}-tier budget, ` +
        "that gives each creative enough delivery for Meta to exit the learning phase.";

      const draftSummary = {
        campaign_name: draft.campaign_name,
        objective: OBJECTIVE_LABELS[effectiveObjective] || effectiveObjective,
        objective_raw: effectiveObjective,
        ...(objectivePlacementReason && { objective_placement_reason: objectivePlacementReason }),
        ...(objectiveOverrideSuggestion && { objective_override_explanation: objectiveOverrideSuggestion }),
        ...((objectiveOverrideSuggestion || userOverrideSuggestion) && {
          override_suggestion_to_surface: objectiveOverrideSuggestion || userOverrideSuggestion,
        }),
        budget_total_cents: draft.budget_total_cents,
        budget_display: budgetDisplay,
        budget_tier: budgetTier,
        campaign_duration_days: args.campaign_duration_days,
        ad_sets: draft.ad_sets.map((as) => ({ name: as.name, budget: `$${(as.budget_cents / 100).toFixed(0)}/day` })),
        warnings: guardrailResult.warnings || [],
        strategy_reasoning: structureReasoning || strategyPlan.reasoning,
        ads_to_test_count: adsToTestCount,
        ads_to_test_reason: adsToTestReason,
        strategy_suggestions: strategySuggestions,
        ...(budgetAdequacy?.message && { budget_suggestion: budgetAdequacy.message }),
        recommended_ads: recommendedAds.length > 0 ? recommendedAds : undefined,
        is_cold_start: businessProfile?.isColdStart === true,
        ...(businessProfile?.breakEvenROAS != null && { break_even_roas: businessProfile.breakEvenROAS }),
        ...(businessProfile?.breakEvenCPA != null && { break_even_cpa: businessProfile.breakEvenCPA }),
      };

      return JSON.stringify({
        draft_id: row.id,
        draft_summary: draftSummary,
        reason: args.reason,
      });
    },
  });
}
