/**
 * Phase 5 (prompt-diet) regression: the system prompt must be sent as a cached
 * prefix so the 12-step tool loop and repeat turns read tools+system from
 * Anthropic's cache instead of paying full price on every step.
 *
 * With PROMPT_CACHE_ENABLED on (default) the system prompt rides as a leading
 * system MESSAGE carrying providerOptions.anthropic.cacheControl (the shape the
 * @ai-sdk/anthropic provider turns into a cache_control breakpoint), and the
 * top-level `system` string is dropped. The kill switch (="false") restores the
 * plain `system` string with no cache breakpoint.
 */

import { describe, it, expect, vi, afterEach } from "vitest";

const mockStreamText = vi.fn();
vi.mock("@/lib/ai/core", () => ({
  streamTextWithFallback: (...args) => mockStreamText(...args),
}));

import { chatStreamUnified } from "../chatStreamUnified";
import { PROMPT_CACHE_TTL, cacheWriteMultiplier } from "@/lib/billing/creditConfig";

function makeResult() {
  return {
    result: {
      fullStream: (async function* () {
        yield { type: "text-delta", text: "ok" };
      })(),
      usage: Promise.resolve({ promptTokens: 1, completionTokens: 1 }),
    },
  };
}

/** Run one turn and return the options passed to streamTextWithFallback. */
async function optionsFor(env) {
  if (env === undefined) delete process.env.PROMPT_CACHE_ENABLED;
  else process.env.PROMPT_CACHE_ENABLED = env;
  mockStreamText.mockReset().mockImplementation(() => makeResult());
  for await (const _ of chatStreamUnified({
    message: "hi",
    history: [{ role: "user", content: "earlier" }],
    systemPrompt: "SYSTEM_PROMPT_BODY",
    tools: {},
    mode: "converse",
  })) {
  }
  return mockStreamText.mock.calls[0][1];
}

/** Same, but with a tool registry, so the tools breakpoint is observable. */
async function optionsWithTools(env) {
  if (env === undefined) delete process.env.PROMPT_CACHE_ENABLED;
  else process.env.PROMPT_CACHE_ENABLED = env;
  mockStreamText.mockReset().mockImplementation(() => makeResult());
  for await (const _ of chatStreamUnified({
    message: "hi",
    history: [],
    systemPrompt: "SYSTEM_PROMPT_BODY",
    tools: { alpha: { description: "a" }, beta: { description: "b" } },
    mode: "converse",
  })) {
    // drain
  }
  return mockStreamText.mock.calls[0][1];
}

describe("chatStreamUnified — prompt caching", () => {
  afterEach(() => {
    delete process.env.PROMPT_CACHE_ENABLED;
  });

  it("sends the system prompt as a cache-marked leading message by default", async () => {
    const opts = await optionsFor(undefined);
    expect(opts.system).toBeUndefined();
    const first = opts.messages[0];
    expect(first.role).toBe("system");
    expect(first.content).toBe("SYSTEM_PROMPT_BODY");
    expect(first.providerOptions.anthropic.cacheControl).toEqual({
      type: "ephemeral",
      ttl: PROMPT_CACHE_TTL,
    });
    // The real conversation still follows the cached system message.
    expect(opts.messages.some((m) => m.role === "user")).toBe(true);
  });

  // The TTL we send and the write premium we bill are one constant, because the
  // provider reports cache creation as a single number with no TTL attached. If
  // these ever drift, every chat turn misprices its single largest line.
  it("asks for the TTL the pricing table charges for", async () => {
    const opts = await optionsFor(undefined);
    const sent = opts.messages[0].providerOptions.anthropic.cacheControl.ttl;
    expect(sent).toBe(PROMPT_CACHE_TTL);
    expect(cacheWriteMultiplier(sent)).toBe(cacheWriteMultiplier());
  });

  // The tool schemas are the biggest and most static thing we send (~24k tokens).
  // They must carry their OWN breakpoint, so a per-turn prompt change cannot
  // invalidate them — that invalidation was 64% of what a chat turn cost.
  it("puts a cache breakpoint on the last tool", async () => {
    const opts = await optionsWithTools(undefined);
    const names = Object.keys(opts.tools);
    const last = opts.tools[names[names.length - 1]];
    expect(last.providerOptions.anthropic.cacheControl.ttl).toBe(PROMPT_CACHE_TTL);
    // Only the last one — a breakpoint per tool would blow Anthropic's limit of 4.
    for (const n of names.slice(0, -1)) {
      expect(opts.tools[n].providerOptions).toBeUndefined();
    }
  });

  // The volatile half of the prompt rides in a SECOND, uncached system message.
  // Cached and uncached must stay byte-identical in what the model reads.
  it("splits a { stable, volatile } prompt into cached + uncached system messages", async () => {
    mockStreamText.mockReset().mockImplementation(() => makeResult());
    for await (const _ of chatStreamUnified({
      message: "hi",
      history: [],
      systemPrompt: { stable: "STABLE_HALF", volatile: "VOLATILE_HALF" },
      tools: {},
      mode: "converse",
    })) {
      // drain
    }
    const opts = mockStreamText.mock.calls[0][1];
    const systems = opts.messages.filter((m) => m.role === "system");
    expect(systems).toHaveLength(2);
    expect(systems[0].content).toBe("STABLE_HALF");
    expect(systems[0].providerOptions.anthropic.cacheControl).toBeTruthy();
    expect(systems[1].content).toBe("VOLATILE_HALF");
    expect(systems[1].providerOptions).toBeUndefined();
  });

  it("falls back to a plain system string when the kill switch is off", async () => {
    const opts = await optionsFor("false");
    expect(opts.system).toBe("SYSTEM_PROMPT_BODY");
    expect(opts.messages[0].role).not.toBe("system");
  });
});
