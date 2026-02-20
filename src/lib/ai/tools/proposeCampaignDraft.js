/**
 * propose_campaign_draft tool — Phase 1 structured draft with guardrails.
 * Handles daily vs total budget; returns draft_summary for approval card.
 */

import { tool } from "ai";
import { z } from "zod";
import { runGuardrails } from "@/lib/ads/guardrails";
import { getMinimumBudgets } from "@/services/meta";

const adSetSchema = z.object({
  name: z.string(),
  budget_cents: z.number().int().positive(),
  targeting: z.record(z.unknown()).optional(),
  optimization_event: z.string(),
});

const OBJECTIVE_LABELS = {
  OUTCOME_LEADS: "Leads",
  OUTCOME_SALES: "Sales",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_ENGAGEMENT: "Engagement",
  OUTCOME_AWARENESS: "Awareness",
};

export function createProposeCampaignDraftTool(context) {
  const { supabase, userId, conversationId } = context;

  return tool({
    description:
      "Propose a campaign draft. Budget: daily → budget_type=daily; total → budget_type=total + campaign_duration_days. Convert to daily: daily_cents = total/days. " +
      "campaign_name: Relevant to goal/product/timeframe. NEVER past dates. " +
      "ad_sets: <$30/day conversions → 1 ad set 'Broad — Let the platform find your best customers'. $30-60 → 1-2. $60+ → 2-3. Default BROAD; only use interest segments when user explicitly requests. " +
      "Meta: leads/sales min $20/day, recommend $40. traffic ~$5. Ask for duration if total budget given without days.",
    inputSchema: z.object({
      objective: z.string(),
      campaign_name: z.string(),
      budget_total_cents: z.number().int().positive(),
      budget_type: z.enum(["daily", "total"]).default("daily"),
      campaign_duration_days: z.number().int().min(1).max(365).optional(),
      ad_sets: z.array(adSetSchema).min(1).max(5),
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

      const draft = {
        objective: args.objective,
        campaign_name: args.campaign_name,
        budget_total_cents: dailyBudgetCents,
        ad_sets: args.ad_sets,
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

      const guardrailResult = runGuardrails(draft, { metaMinimums });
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

      const draftSummary = {
        campaign_name: draft.campaign_name,
        objective: OBJECTIVE_LABELS[args.objective] || args.objective,
        budget_display: budgetDisplay,
        campaign_duration_days: args.campaign_duration_days,
        ad_sets: draft.ad_sets.map((as) => ({ name: as.name, budget: `$${(as.budget_cents / 100).toFixed(0)}/day` })),
        warnings: guardrailResult.warnings || [],
      };

      return JSON.stringify({
        draft_id: row.id,
        draft_summary: draftSummary,
        reason: args.reason,
      });
    },
  });
}
