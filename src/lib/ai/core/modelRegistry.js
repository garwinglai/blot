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

  // The whole 2.5 line (pro, flash, flash-lite) shuts down 2026-10-16, and
  // Google enforces early: gemini-2.5-pro already 404s for projects without
  // prior usage ("no longer available to new users"). Both entries below are
  // current-generation replacements, mapped to hold each tier's COST profile:
  //   2.5-pro   $1.25/$10   → 3.5-flash       $1.50/$9.00   (flagship, ~same)
  //   2.5-flash $0.30/$2.50 → 3.1-flash-lite  $0.25/$1.50   (fast, cheaper)
  // Do NOT promote 3.5-flash into the `fast` chain — at $1.50 input it is 5x
  // gemini-2.5-flash and would quietly multiply COGS on the highest-volume path.

  // Google's named replacement for 2.5-flash. Verified live on a real mp4: it
  // reported camera MOTION ("slowly zooms in on a dark burrow"), which needs
  // multiple decoded frames. No shutdown date announced. Head of `video`.
  "gemini-3.5-flash": {
    model: google("gemini-3.5-flash"),
    label: "Gemini 3.5 Flash",
    provider: "Google",
    providerOptions: {},
    reasoningStreams: false,
    tier: "flagship",
  },

  // Fast tier + video backstop. Current-generation (shutdown no earlier than
  // 2027-05-07) and video-verified ("slow, smooth push-in toward the base of
  // the tree"), so it outlives the 2.5 wave it replaces.
  "gemini-3.1-flash-lite": {
    model: google("gemini-3.1-flash-lite"),
    label: "Gemini 3.1 Flash Lite",
    provider: "Google",
    providerOptions: {},
    reasoningStreams: false,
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
  chat:    ["claude-sonnet", "gpt-5.2", "gemini-3.5-flash"],
  fast:    ["o4-mini", "gemini-3.1-flash-lite", "claude-haiku"],
  vision:  ["gpt-5.2", "gemini-3.5-flash", "claude-sonnet"],
  // VIDEO understanding — Gemini only. Anthropic and OpenAI take images and PDFs,
  // not video, so this chain must never fall back onto them: a video part sent to
  // a non-Gemini model errors (or worse, is silently ignored and the model
  // hallucinates a description). Gemini samples ~1 fps + audio with timestamps.
  // Both entries verified against the live API on a real mp4, and both are
  // current-generation. Deliberately NOT gemini-2.5-pro (Google already cut it
  // off for projects without prior usage — "no longer available to new users",
  // 404) and NOT gemini-2.5-flash: it works today but sits on the same
  // 2026-10-16 shutdown wave, and Google has been enforcing that wave early and
  // without warning. A fallback that dies with the thing it backs up is not one.
  video:   ["gemini-3.5-flash", "gemini-3.1-flash-lite"],
  premium: ["claude-sonnet", "gpt-5.2"],
};
