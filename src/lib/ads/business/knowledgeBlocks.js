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
import { getPlatformBestPracticesBlock } from "@/playbooks/platformBestPracticesPlaybook";
import { getObjectiveBudgetGuidanceBlock } from "@/playbooks/objectiveBudgetGuidancePlaybook";
import { getMetaPlatformSetupBlock } from "@/playbooks/metaPlatformSetupPlaybook";

/**
 * Get the knowledge block string for a given intent.
 * @param {string} intent - Detected intent from detectCampaignIntent
 * @param {Object} [context] - Optional context for future use (business profile, etc.)
 * @returns {string|null} Knowledge block to append to system prompt, or null
 */
export function getKnowledgeBlockForIntent(intent, context = {}) {
  switch (intent) {
    case "education":
      return getEducationBlock();
    case "strategic_advice":
      return getStrategicAdviceBlock();
    case "creative_direction":
      return getCreativeDirectionBlock();
    case "budget_strategy":
      return getBudgetStrategyBlock();
    case "general_marketing":
      // General marketing gets funnel strategy + platform basics
      // (most general questions benefit from these two)
      return getFunnelStrategyBlock();
    // Intents that rely on existing tools, web search, or existing prompt handling:
    case "campaign_creation":
    case "soft_campaign":
    case "discovery":
    case "performance_analysis":
    case "competitive_market":
    case "none":
    default:
      return null;
  }
}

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
