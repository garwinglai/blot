/**
 * AI Module Exports
 *
 * Structure:
 * - core/             Models, router, context (shared infrastructure)
 * - agents/           Per-agent folders (strategist, analyst, converse, titler, brand, blot)
 * - shared/           Cross-agent runtime + tools (chatRuntime, webSearch, proposePlanEdit, thinkingPhrases, multiActionDetector)
 * - classification/   Mode + intent classifiers
 * - diagnostics/      v5 diagnostic helpers
 */

export { generateTextWithFallback, generateObjectWithFallback, streamTextWithFallback } from "./core";
export { generateTitle } from "./agents/titler";
export { analyzeBrandFromContent, analyzeVisualProfile, classifyImages, filterImagesBySize } from "./agents/brand";
