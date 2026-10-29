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

// ── Capability vocabulary ────────────────────────────────────────────
//
// `capabilities` is what lets Auto pick a model instead of guessing. Two kinds
// of field, and the difference matters:
//
//   HARD (vision / video / tools) — can this model do the job AT ALL. Getting one
//   wrong produces a BROKEN turn, not a worse one: a video part sent to a
//   non-Gemini model errors, or (worse) is silently dropped and the model
//   hallucinates a description of footage it never saw.
//
//   SOFT (quality) — an ORDERING for "which of the survivors is best". It is a
//   rank, never a score: it is compared, never multiplied or averaged into
//   anything. Higher = better output on hard reasoning and prose.
//
// `tools` is "strong" only for models we have actually watched drive a
// multi-step tool loop reliably. Blot's chat turns are tool-heavy, so a model
// that merely *supports* function calling is "basic", not "strong".

export const QUALITY = { BASIC: 1, GOOD: 2, HIGH: 3, TOP: 4 };

// `billedBy` is WHO SENDS THE INVOICE, which is not always the model's maker:
// GPT-5.2 is OpenAI's model but reaches us through OpenRouter, so OpenRouter is
// who charges us for it. Reconciling our recorded COGS against a real bill has to
// group by the biller, not the brand.

// ── Model definitions ────────────────────────────────────────────────

export const MODELS = {
  // ── Anthropic ──

  "claude-sonnet": {
    model: anthropic("claude-sonnet-4-6"),
    label: "Claude Sonnet 4.6",
    provider: "Anthropic",
    // ADAPTIVE, not enabled+budgetTokens. The dialect is the whole feature on a
    // tool-bearing turn: `adaptive` auto-enables INTERLEAVED thinking on 4.6-gen
    // models (no beta header), which is what lets Claude reason again AFTER a
    // tool_result. `enabled` does not — it buys one thinking block at step 1,
    // before any grounding tool has answered, and then silence for the rest of a
    // 12-step chain. `budgetTokens` is also deprecated on 4.6 and 400s on Opus 4.8.
    // Effort is the depth knob and is set per turn — see shared/chatThinking.js.
    providerOptions: {
      anthropic: { thinking: { type: "adaptive" } },
    },
    reasoningStreams: true,
    capabilities: { vision: true, video: false, tools: "strong", quality: QUALITY.HIGH },
    billedBy: "Anthropic",
    tier: "flagship",
  },

  "claude-opus": {
    model: anthropic("claude-opus-4-8"),
    label: "Claude Opus 4.8",
    provider: "Anthropic",
    // ADAPTIVE thinking + an effort knob. `adaptive` is the ONLY on-mode here:
    // `enabled` 400s on this model and `budgetTokens` was removed outright. Same
    // shape as Sonnet above now — the two models stopped needing different dialects
    // when Sonnet moved off enabled+budgetTokens. Note Opus defaults thinking
    // display to "omitted", so it reasons and bills but streams empty reasoning
    // text; the provider gives us no way to ask for a summary. This is the CHAT
    // default used by campaign-pinned follow-ups (via preferredModel): medium
    // effort so replies stay responsive. Callers override effort per turn.
    providerOptions: {
      anthropic: { thinking: { type: "adaptive" }, effort: "medium" },
    },
    reasoningStreams: true,
    capabilities: { vision: true, video: false, tools: "strong", quality: QUALITY.TOP },
    billedBy: "Anthropic",
    tier: "flagship",
  },

  // ⚠️ THE CURRENT SONNET, FOR SPEED (speed audit 2026-10-11). Same 10-ad angle menu, same brief:
  // Opus 4.8 at high 116-127s, this at medium 26-31s, with the same bets and as few fact faults
  // (Blot, UNREAL, Northgate). @ai-sdk/anthropic 3.0.38 does not know this id, so structured
  // calls pass `native: true` (reference_sdk_unknown_model_structured_output).
  "claude-sonnet-5": {
    model: anthropic("claude-sonnet-5-5"),
    label: "Claude Sonnet 5.5",
    provider: "Anthropic",
    providerOptions: {
      anthropic: { thinking: { type: "adaptive" }, effort: "medium" },
    },
    reasoningStreams: true,
    // forcedToolChoice: a forced tool call ("tool" or "any") 400s on this model, thinking or not.
    capabilities: { vision: true, video: false, tools: "strong", quality: QUALITY.TOP, forcedToolChoice: false },
    billedBy: "Anthropic",
    tier: "flagship",
  },

  "claude-haiku": {
    model: anthropic("claude-haiku-4-5-20251001"),
    label: "Claude Haiku 4.5",
    provider: "Anthropic",
    providerOptions: {},
    reasoningStreams: false,
    capabilities: { vision: true, video: false, tools: "basic", quality: QUALITY.GOOD },
    billedBy: "Anthropic",
    tier: "fast",
  },

  // ── OpenAI (via OpenRouter) ──

  // `usage: { include: true }` turns on OpenRouter usage accounting, which returns
  // the ACTUAL dollar cost of the call in providerMetadata.openrouter.usage.cost.
  // OpenRouter is the only provider we use that reports cost at all — Anthropic
  // and Google return token counts only — so on these models we bill the real
  // number instead of multiplying tokens by our own price table.
  "gpt-5.2": {
    model: openrouter("openai/gpt-5.2"),
    label: "GPT-5.2",
    provider: "OpenAI",
    providerOptions: {
      openrouter: { reasoning: { max_tokens: 10000 }, usage: { include: true } },
    },
    reasoningStreams: true,
    capabilities: { vision: true, video: false, tools: "strong", quality: QUALITY.HIGH },
    billedBy: "OpenRouter",
    tier: "flagship",
  },

  "o4-mini": {
    model: openrouter("openai/o4-mini"),
    label: "o4-mini",
    provider: "OpenRouter",
    providerOptions: {
      openrouter: { reasoning: { max_tokens: 10000 }, usage: { include: true } },
    },
    reasoningStreams: true,
    capabilities: { vision: true, video: false, tools: "basic", quality: QUALITY.GOOD },
    billedBy: "OpenRouter",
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
    capabilities: { vision: true, video: true, tools: "basic", quality: QUALITY.HIGH },
    billedBy: "Google",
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
    capabilities: { vision: true, video: true, tools: "basic", quality: QUALITY.BASIC },
    billedBy: "Google",
    tier: "fast",
  },
};

// ── Fallback chains (ordered by preference) ──────────────────────────

export const CHAINS = {
  // Deep structured work outside the campaign read (ad writing, angles, ad review, brand facts):
  // strongest model first, Sonnet as the load-shed fallback. Decoupled from `chat` so the
  // analysis brain and the conversational brain can be tuned independently.
  analysis: ["claude-opus", "claude-sonnet"],
  // ⚠️ THE CAMPAIGN READ IS OPUS ONLY. Eval 2026-10-28 on the planted-truth campaign (5 variants
  // x 3 runs, blind graded): Opus got every call right at every effort; Sonnet 4.6 with thinking
  // was no faster (149s), paused an ad too new to judge, and in 2 of 3 runs read every money
  // figure 100x too high ($94,594 for $946). It was this read's fallback. A failed attempt now
  // retries on Opus at low effort instead (reason.js), which was fast and correct in that eval.
  campaignRead: ["claude-opus"],
  chat:    ["claude-sonnet", "gpt-5.2", "gemini-3.5-flash"],
  // The chat turn itself (Auto's pick). Sonnet 5.5 ends a tool turn in ~5s against 9-12s on 4.6
  // (probe 2026-10-11). Its own chain, NOT `chat`: a structured call on `chat` without
  // `native: true` 400s on 5.x ("tool_choice ... not supported") and does not fall back.
  chatTurn: ["claude-sonnet-5", "claude-sonnet", "gpt-5.2", "gemini-3.5-flash"],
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
