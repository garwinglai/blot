/**
 * consult_budget_assessment — read-only tool for CONVERSE mode.
 * Computes learning phase viability, break-even metrics, and industry benchmarks.
 * Pure deterministic computation — no DB or API calls.
 */

import { tool } from "ai";
import { z } from "zod";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";

const OBJECTIVE_MAP = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

export function createConsultBudgetAssessmentTool(context) {
  const { brandKit } = context;

  return tool({
    description:
      "Compute industry benchmarks, break-even metrics, and optionally learning phase viability. " +
      "Call with no budget for benchmark-only questions ('what's a good ROAS?'). " +
      "Call with budget for adequacy questions ('is $1000/month enough?'). " +
      "If you need margin/AOV data, call consult_product_catalog first.",
    inputSchema: z.object({
      daily_budget_cents: z.number().int().positive().optional()
        .describe("Daily budget in cents. Omit for benchmark-only questions. Provide for budget adequacy checks."),
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]).default("SALES")
        .describe("Campaign objective. Default SALES if user hasn't specified."),
      margin_percent: z.number().min(0).max(100).optional()
        .describe("Profit margin %. Get from consult_product_catalog if available."),
      aov_cents: z.number().int().positive().optional()
        .describe("Average order value in cents. Get from consult_product_catalog if available."),
    }),
    execute: async ({ daily_budget_cents, objective, margin_percent, aov_cents }) => {
      try {
        const industryCategory = brandKit?.industry_category || brandKit?.industry || null;
        const metaObjective = OBJECTIVE_MAP[objective] || "OUTCOME_SALES";

        // Compute break-even from margin if provided
        let breakEvenROAS = null;
        let breakEvenCPA = null;
        if (margin_percent && margin_percent > 0) {
          breakEvenROAS = Math.round((1 / (margin_percent / 100)) * 100) / 100;
          if (aov_cents) {
            breakEvenCPA = Math.round(aov_cents * (margin_percent / 100));
          }
        }

        // Viability check only when budget is provided
        let viability = null;
        if (daily_budget_cents) {
          const result = learningPhaseViabilityCheck({
            dailyBudgetCents: daily_budget_cents,
            targetCpaCents: breakEvenCPA,
            adSetCount: 1,
            metaObjective,
            industryCategory,
            brandKit,
          });
          viability = {
            learningPhaseRisk: result.learningPhaseRisk,
            projectedWeeklyConversions: result.projectedWeeklyConversions,
            warning: result.warning,
            remedies: result.remedies,
            recommendedBudgetCents: result.recommendedBudgetCents,
            recommendedObjective: result.recommendedObjective,
          };
        }

        const benchmarks = lookupIndustryBenchmarks(industryCategory);

        return JSON.stringify({
          ...(viability && { viability }),
          breakEvenROAS,
          breakEvenCPA,
          industryBenchmarks: benchmarks
            ? {
                cpc_cents: benchmarks.cpc_cents, cpm_low_cents: benchmarks.cpm_low_cents,
                cpm_high_cents: benchmarks.cpm_high_cents, cpa_cents: benchmarks.cpa_cents,
                cpl_cents: benchmarks.cpl_cents, ctr_pct: benchmarks.ctr_pct,
                conversion_rate_pct: benchmarks.conversion_rate_pct, avg_roas: benchmarks.avg_roas,
              }
            : null,
          industry: industryCategory || "unknown",
        });
      } catch (err) {
        return JSON.stringify({ error: err.message || "Budget assessment failed" });
      }
    },
  });
}
