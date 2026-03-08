/**
 * AI Module Exports
 *
 * Structure:
 * - core/     Models, router, context (shared infrastructure)
 * - chat/     Chat flow, system prompts
 * - prompts/  Specialized prompt builders (campaign, home, brand analysis)
 * - tools/    Campaign action tools
 * - brand/    Brand analysis from websites (text, visual, images)
 * - generation/ Ad copy generation
 * - leads/    Lead search query refinement
 */

export { chatModel, fastModel, visionModel, generateTextWithFallback, generateObjectWithFallback, streamTextWithFallback, buildMentionContext } from "./core";
export { buildSystemPrompt, MARKETING_SYSTEM_PROMPT, AD_PROMPT_ENHANCER, buildAdPromptEnhancement } from "./chat";
export { buildCampaignAnalystPrompt, CAMPAIGN_ANALYST_SYSTEM_PROMPT } from "./prompts";
export { buildHomeActionsPrompt, HOME_ACTIONS_SYSTEM_PROMPT } from "./prompts";
export { buildPlanAgentPrompt } from "./prompts";
export { buildAnalystAgentPrompt } from "./prompts";
export { chat, chatStream, chatStreamWithTools, generateTitle } from "./chat";
export { refineLeadQuery } from "./leads";
export { analyzeBrandFromContent, extractLogoUrl, analyzeVisualProfile, classifyImages, filterImagesBySize } from "./brand";
export { generateAdCopy } from "./generation";
