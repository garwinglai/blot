import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MODELS } from "@/lib/ai/core/modelRegistry";

/**
 * The dialect table is the one place a wrong value is a hard 400 rather than a
 * degraded answer, so it gets asserted rather than trusted:
 *
 *   - `budgetTokens` is deprecated on Sonnet 4.6 and REMOVED on Opus 4.8 (400).
 *   - `{type:"enabled"}` 400s on Opus 4.8 outright.
 *   - Only `{type:"adaptive"}` auto-enables interleaved thinking, which is the
 *     entire reason this exists — see chatThinking.js.
 *
 * These are also the assertions that would have caught the original bug, where the
 * thinking config was unreachable for every chat turn.
 */

const ANTHROPIC_CHAT = ["claude-sonnet", "claude-opus"];

async function loadFresh() {
  vi.resetModules();
  return import("../chatThinking");
}

describe("chatThinkingProviderOptions", () => {
  const original = { ...process.env };
  beforeEach(() => {
    delete process.env.CHAT_THINKING;
    delete process.env.CHAT_EFFORT;
    delete process.env.CHAT_EFFORT_DEEP;
  });
  afterEach(() => {
    process.env = { ...original };
  });

  it("uses the adaptive dialect on both Anthropic chat models, with no budgetTokens", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const resolve = chatThinkingProviderOptions({ mode: "converse" });
    for (const key of ANTHROPIC_CHAT) {
      const opts = resolve(key);
      expect(opts?.anthropic?.thinking, key).toEqual({ type: "adaptive" });
      // Presence, not value: `budgetTokens: undefined` would still serialize a
      // budget_tokens key on some paths, and on Opus 4.8 that is a 400.
      expect(Object.keys(opts.anthropic.thinking), key).toEqual(["type"]);
    }
  });

  it("never emits the enabled dialect, on any model or turn shape", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const turns = [
      { mode: "converse" },
      { mode: "plan" },
      { mode: "analyze" },
      { mode: "converse", needsExtendedThinking: true },
      {},
    ];
    for (const turn of turns) {
      const resolve = chatThinkingProviderOptions(turn);
      for (const key of Object.keys(MODELS)) {
        expect(resolve(key)?.anthropic?.thinking?.type, `${key} / ${JSON.stringify(turn)}`)
          .not.toBe("enabled");
      }
    }
  });

  it("leaves every non-Anthropic-chat model alone so its registry options survive", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const resolve = chatThinkingProviderOptions({ mode: "plan" });
    // gpt-5.2 / o4-mini carry openrouter.usage.include, which is the ONLY source of
    // real OpenRouter cost. Returning anything for them risks displacing it.
    for (const key of Object.keys(MODELS)) {
      if (ANTHROPIC_CHAT.includes(key)) continue;
      expect(resolve(key), key).toBeNull();
    }
  });

  it("spends deep effort on plan, analyze, and classifier-flagged turns", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const effortFor = (turn) => chatThinkingProviderOptions(turn)("claude-sonnet").anthropic.effort;

    expect(effortFor({ mode: "plan" })).toBe("max");
    expect(effortFor({ mode: "analyze" })).toBe("max");
    // The load-bearing case: the turn that calls build_campaign can still be
    // "converse", because effectiveMode only flips to "plan" once a working draft
    // exists. needsExtendedThinking is what catches it.
    expect(effortFor({ mode: "converse", needsExtendedThinking: true })).toBe("max");
    expect(effortFor({ mode: "converse" })).toBe("high");
  });

  it("keeps effort inside the provider's enum", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    // @ai-sdk/anthropic 3.0.38 parses effort as low|medium|high|max. `xhigh` exists
    // in the API on some models but fails the provider's own zod parse first.
    const allowed = ["low", "medium", "high", "max"];
    for (const turn of [{ mode: "converse" }, { mode: "plan" }]) {
      const resolve = chatThinkingProviderOptions(turn);
      for (const key of ANTHROPIC_CHAT) {
        expect(allowed, `${key} / ${turn.mode}`).toContain(resolve(key).anthropic.effort);
      }
    }
  });

  it("honors the env overrides for both effort tiers", async () => {
    process.env.CHAT_EFFORT = "medium";
    process.env.CHAT_EFFORT_DEEP = "high";
    const { chatThinkingProviderOptions } = await loadFresh();
    expect(chatThinkingProviderOptions({ mode: "converse" })("claude-sonnet").anthropic.effort).toBe("medium");
    expect(chatThinkingProviderOptions({ mode: "plan" })("claude-sonnet").anthropic.effort).toBe("high");
  });

  it("CHAT_THINKING=0 is a complete kill switch", async () => {
    process.env.CHAT_THINKING = "0";
    const { chatThinkingProviderOptions } = await loadFresh();
    for (const turn of [{ mode: "plan" }, { mode: "analyze" }, { mode: "converse" }]) {
      const resolve = chatThinkingProviderOptions(turn);
      for (const key of Object.keys(MODELS)) {
        expect(resolve(key), `${key} / ${turn.mode}`).toBeNull();
      }
    }
  });

  it("resolves every registered model without throwing", async () => {
    const { chatThinkingProviderOptions } = await loadFresh();
    const resolve = chatThinkingProviderOptions({ mode: "plan" });
    // Coverage guard. Adding a model to the registry without deciding its thinking
    // dialect should fail here, not ship a 400 to a live campaign build.
    expect(Object.keys(MODELS).length).toBeGreaterThan(0);
    for (const key of Object.keys(MODELS)) {
      expect(() => resolve(key), key).not.toThrow();
    }
  });
});

describe("isDeepThinkTurn", () => {
  it("is total over the turn shapes the stream layer can hand it", async () => {
    const { isDeepThinkTurn } = await loadFresh();
    expect(isDeepThinkTurn({ mode: "plan" })).toBe(true);
    expect(isDeepThinkTurn({ mode: "analyze" })).toBe(true);
    expect(isDeepThinkTurn({ needsExtendedThinking: true })).toBe(true);
    expect(isDeepThinkTurn({ mode: "converse" })).toBe(false);
    expect(isDeepThinkTurn({})).toBe(false);
    expect(isDeepThinkTurn()).toBe(false);
  });
});
