/**
 * AI Model Factory
 * Centralized model creation for Claude
 */

import { ChatAnthropic } from "@langchain/anthropic";

/**
 * Create the main chat model (Claude Sonnet 4)
 * Best balance of quality and speed for conversations
 */
export function createChatModel() {
  return new ChatAnthropic({
    modelName: "claude-sonnet-4-20250514",
    temperature: 0.7,
    maxTokens: 4096,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  });
}

/**
 * Create a fast model (Claude Haiku 4.5)
 * For high-volume tasks like title generation
 * Matches Sonnet 4 on coding at 1/3 the cost, 4-5x faster
 */
export function createFastModel() {
  return new ChatAnthropic({
    modelName: "claude-haiku-4-5-20251001",
    temperature: 0.5,
    maxTokens: 4096, // Increased from 1024 - creative direction JSON needs more tokens
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  });
}
