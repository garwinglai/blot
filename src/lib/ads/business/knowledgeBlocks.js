/**
 * Knowledge block resolver — maps intents to playbook knowledge blocks.
 * Only ONE block injected per turn to prevent prompt bloat.
 *
 * Intents that return null rely on existing tools or web search:
 * - campaign_creation: existing intake flow handles it
 * - soft_campaign: existing clarification prompt
 * - discovery: existing discovery handling
 * - performance_analysis: existing analyze_ad_performance tool
 * - competitive_market: web search (dynamic data)
 * - none: no knowledge needed
 */

import { getEducationBlock } from "@/playbooks/educationPlaybook";
import { getStrategicAdviceBlock } from "@/playbooks/strategicAdvicePlaybook";
import { getCreativeDirectionBlock } from "@/playbooks/creativeDirectionPlaybook";
import { getBudgetStrategyBlock } from "@/playbooks/budgetStrategyPlaybook";
import { getFunnelStrategyBlock } from "@/playbooks/funnelStrategyPlaybook";
import { getObjectiveBudgetGuidanceBlock } from "@/playbooks/objectiveBudgetGuidancePlaybook";
import { getMetaPlatformSetupBlock } from "@/playbooks/metaPlatformSetupPlaybook";

/**
 * Get the knowledge block for a topic slug (from LLM classifier output).
 * @param {string} topic - Topic slug from classifyMode knowledge_topics
 * @returns {string|null}
 */
export function getKnowledgeBlockForTopic(topic, context = {}) {
  switch (topic) {
    case "education":
      return getEducationBlock();
    case "strategic_advice":
      return getStrategicAdviceBlock();
    case "creative_direction":
      return getCreativeDirectionBlock();
    case "budget_strategy":
      return getBudgetStrategyBlock();
    case "funnel_strategy":
      return getFunnelStrategyBlock();
    case "objective_budget_guidance":
      return getObjectiveBudgetGuidanceBlock(context.businessModel);
    case "meta_platform_setup":
      return getMetaPlatformSetupBlock();
    default:
      return null;
  }
}
