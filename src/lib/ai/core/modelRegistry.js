/**
 * AI Model Registry
 * Central config for every model — SDK instance, provider options, reasoning support, and cost tier.
 *
 * 3 providers × 2 tiers (flagship + fast) = 6 models
 * Anthropic & Google: direct SDK | OpenAI: via OpenRouter
 */

import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";

// ── OpenRouter client (used for OpenAI models) ──────────────────────

const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
});

// ── Model definitions ────────────────────────────────────────────────

export const MODELS = {
  // ── Auto (OpenRouter meta-router — picks the best model per prompt) ──

  "auto": {
    model: openrouter("openrouter/auto"),
    label: "Auto",
    provider: "OpenRouter",
    providerOptions: {
      openrouter: { reasoning: { max_tokens: 10000 } },
    },
    reasoningStreams: true,
    tier: "auto",
  },

  // ── Anthropic ──

  "claude-sonnet": {
    model: anthropic("claude-sonnet-4-20250514"),
    label: "Claude Sonnet 4",
    provider: "Anthropic",
    providerOptions: {
      anthropic: { thinking: { type: "enabled", budgetTokens: 10000 } },
    },
    reasoningStreams: true,
    tier: "flagship",
  },

  "claude-haiku": {
    model: anthropic("claude-haiku-4-5-20251001"),
    label: "Claude Haiku 4.5",
    provider: "Anthropic",
    providerOptions: {},
    reasoningStreams: false,
    tier: "fast",
  },

  // ── OpenAI (via OpenRouter) ──

  "gpt-5.2": {
    model: openrouter("openai/gpt-5.2"),
    label: "GPT-5.2",
    provider: "OpenAI",
    providerOptions: {
      openrouter: { reasoning: { max_tokens: 10000 } },
    },
    reasoningStreams: true,
    tier: "flagship",
  },

  "o4-mini": {
    model: openrouter("openai/o4-mini"),
    label: "o4-mini",
    provider: "OpenRouter",
    providerOptions: {
      openrouter: { reasoning: { max_tokens: 10000 } },
    },
    reasoningStreams: true,
    tier: "fast",
  },

  // ── Google (direct SDK) ──

  "gemini-2.5-pro": {
    model: google("gemini-2.5-pro"),
    label: "Gemini 2.5 Pro",
    provider: "Google",
    providerOptions: {
      google: { thinkingConfig: { thinkingBudget: 10000 } },
    },
    reasoningStreams: true,
    tier: "flagship",
  },

  "gemini-2.5-flash": {
    model: google("gemini-2.5-flash"),
    label: "Gemini 2.5 Flash",
    provider: "Google",
    providerOptions: {
      google: { thinkingConfig: { thinkingBudget: 10000 } },
    },
    reasoningStreams: true,
    tier: "fast",
  },
};

// ── Fallback chains (ordered by preference) ──────────────────────────

export const CHAINS = {
  chat:    ["claude-sonnet", "gpt-5.2", "gemini-2.5-pro"],
  fast:    ["o4-mini", "gemini-2.5-flash", "claude-haiku"],
  vision:  ["gpt-5.2", "gemini-2.5-pro", "claude-sonnet"],
  premium: ["claude-sonnet", "gpt-5.2"],
};
