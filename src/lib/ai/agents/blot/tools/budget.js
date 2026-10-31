/**
 * budget: what a result can cost, what budget clears learning, and what the category pays (step 3).
 *
 * ⚠️ FIVE MATH TOOLS DROPPED, NOT MERGED. compute_min_daily_budget, project_profitability,
 * project_outcome_at_budget, pick_optimization_event and get_seasonality_multiplier re-derived what
 * the assessment already returns from the same functions, and each extra call was a full model round
 * trip (measured 25-30s apiece). Kept: the assessment, the test-size read, and the two benchmark
 * cascades it does not run (this account's own history first, then the category).
 */
import { mergeTool } from "./mergeTool";
import { createConsultBudgetAssessmentTool } from "@/lib/ai/agents/converse/tools/consultBudgetAssessment";
import { createMathTools } from "@/lib/ai/agents/strategist/tools/mathTools";

export function createBudgetTool(ctx = {}) {
  const math = createMathTools(ctx);
  const assess = createConsultBudgetAssessmentTool(ctx);
  return mergeTool({
    description:
      "Money questions, answered from this business's own numbers. "
      + `assess: ${assess.description} `
      + "test_size: how many ads and angles a budget can read, from the daily budget and the projected cost per result assess returned. "
      + "benchmarks: what this category pays (CPM, CTR, CVR, CPA), starting from this product's and this account's own history. "
      + "my_history: this account's past Meta metrics blended with the category, with its sample size.",
    actions: {
      assess: { tool: assess },
      test_size: { tool: math.recommend_test_size },
      benchmarks: { tool: math.get_industry_benchmarks },
      my_history: { tool: math.calibrate_metrics },
    },
  });
}
