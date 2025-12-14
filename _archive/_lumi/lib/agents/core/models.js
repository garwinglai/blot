/**
 * Shared AI Model Configurations
 * 
 * Centralized model creation to ensure consistency across all agents.
 */

import { ChatOpenAI } from "@langchain/openai";

/**
 * Create a standard chat model
 * Used for conversational responses
 */
export function createModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o",
    temperature: 0.7,
    openAIApiKey: process.env.OPENAI_API_KEY,
  });
}

/**
 * Create a JSON mode model
 * Used for structured data extraction
 */
export function createJsonModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o",
    temperature: 0.7,
    openAIApiKey: process.env.OPENAI_API_KEY,
  }).bind({
    response_format: { type: "json_object" },
  });
}

/**
 * Create a low-temperature JSON model
 * Used for precise data extraction (onboarding, etc.)
 */
export function createPreciseJsonModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o",
    temperature: 0.3,
    openAIApiKey: process.env.OPENAI_API_KEY,
    response_format: { type: "json_object" },
  });
}

/**
 * Create a mini model for cost-efficient operations
 * Used for simple tasks like intent classification
 */
export function createMiniModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o-mini",
    temperature: 0.7,
    openAIApiKey: process.env.OPENAI_API_KEY,
  });
}

