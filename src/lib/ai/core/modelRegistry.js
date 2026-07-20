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
  // ── Anthropic ──

  "claude-sonnet": {
    model: anthropic("claude-sonnet-4-6"),
    label: "Claude Sonnet 4.6",
    provider: "Anthropic",
    providerOptions: {
      anthropic: { thinking: { type: "enabled", budgetTokens: 4000 } },
    },
    reasoningStreams: true,
    tier: "flagship",
  },

  "claude-opus": {
    model: anthropic("claude-opus-4-8"),
    label: "Claude Opus 4.8",
    provider: "Anthropic",
    // Opus 4.8 uses ADAPTIVE thinking + an effort knob (NOT Sonnet's enabled+budgetTokens —
    // passing `enabled` 400s on this model). This is the CHAT default used by campaign-pinned
    // follow-ups (via preferredModel): kept at medium effort so replies stay responsive. The
    // analyzer's one-shot read overrides effort to high for a deeper diagnosis.
    providerOptions: {
      anthropic: { thinking: { type: "adaptive" }, effort: "medium" },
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
  // The campaign analyzer's crown-jewel reasoning call — strongest model first, Sonnet as the
  // load-shed fallback. Decoupled from `chat` so the analysis brain and the conversational
  // brain can be tuned independently. Both entries are Anthropic (the analyzer forces the
  // native output_format path, which the per-model thinking dialect rides on).
  analysis: ["claude-opus", "claude-sonnet"],
  chat:    ["claude-sonnet", "gpt-5.2", "gemini-2.5-pro"],
  fast:    ["o4-mini", "gemini-2.5-flash", "claude-haiku"],
  vision:  ["gpt-5.2", "gemini-2.5-pro", "claude-sonnet"],
  // VIDEO understanding — Gemini only. Anthropic and OpenAI take images and PDFs,
  // not video, so this chain must never fall back onto them: a video part sent to
  // a non-Gemini model errors (or worse, is silently ignored and the model
  // hallucinates a description). Gemini samples ~1 fps + audio with timestamps.
  video:   ["gemini-2.5-pro", "gemini-2.5-flash"],
  premium: ["claude-sonnet", "gpt-5.2"],
};
