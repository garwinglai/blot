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
  // eslint-disable-next-line no-empty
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
    expect(first.providerOptions.anthropic.cacheControl).toEqual({ type: "ephemeral" });
    // The real conversation still follows the cached system message.
    expect(opts.messages.some((m) => m.role === "user")).toBe(true);
  });

  it("falls back to a plain system string when the kill switch is off", async () => {
    const opts = await optionsFor("false");
    expect(opts.system).toBe("SYSTEM_PROMPT_BODY");
    expect(opts.messages[0].role).not.toBe("system");
  });
});
