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
export { chat, chatStream, chatStreamWithTools } from "./shared/chatRuntime";
export { generateTitle } from "./agents/titler";
export { buildSystemPrompt, MARKETING_SYSTEM_PROMPT, AD_PROMPT_ENHANCER, buildAdPromptEnhancement } from "./shared/chatRuntime/prompts";
export { buildCampaignAnalystPrompt, CAMPAIGN_ANALYST_SYSTEM_PROMPT } from "./prompts";
export { buildUnifiedPrompt } from "./prompts/buildUnifiedPrompt";
export { refineLeadQuery } from "./agents/leads";
export { analyzeBrandFromContent, extractLogoUrl, analyzeVisualProfile, classifyImages, filterImagesBySize } from "./agents/brand";
export { generateAdCopy } from "./agents/adCopy";
