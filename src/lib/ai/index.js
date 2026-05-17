/**
 * AI Module Exports
 *
 * Structure:
 * - core/             Models, router, context (shared infrastructure)
 * - agents/           Per-agent folders (strategist, analyst, converse, titler, brand, leads, adCopy)
 * - shared/           Cross-agent runtime + tools (chatRuntime, webSearch, proposePlanEdit, thinkingPhrases, multiActionDetector)
 * - classification/   Mode + intent classifiers
 * - diagnostics/      v5 diagnostic helpers
 */

export { chatModel, fastModel, visionModel, generateTextWithFallback, generateObjectWithFallback, streamTextWithFallback, buildMentionContext } from "./core";
export { chat, chatStream, chatStreamWithTools } from "./shared/chatRuntime";
export { buildSystemPrompt, MARKETING_SYSTEM_PROMPT, AD_PROMPT_ENHANCER, buildAdPromptEnhancement } from "./shared/chatRuntime/prompts";
export { generateTitle } from "./agents/titler";
export { refineLeadQuery } from "./agents/leads";
export { analyzeBrandFromContent, extractLogoUrl, analyzeVisualProfile, classifyImages, filterImagesBySize } from "./agents/brand";
export { generateAdCopy } from "./agents/adCopy";
