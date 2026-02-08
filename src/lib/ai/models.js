/**
 * AI Model References
 * Backward-compatible exports that delegate to the model registry.
 * Existing call sites can keep importing chatModel / fastModel unchanged.
 */

import { MODELS } from "./modelRegistry";

/** Main chat model — Claude Sonnet 4 (direct Anthropic, reasoning) */
export const chatModel = MODELS["claude-sonnet"].model;

/** Fast model — o4-mini via OpenRouter (cheap reasoning) */
export const fastModel = MODELS["o4-mini"].model;

/** Vision model — GPT-5.2 via OpenRouter (strong multimodal) */
export const visionModel = MODELS["gpt-5.2"].model;
