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

  /**
   * The conversation-stable half gets its OWN breakpoint, between the cross-conversation
   * system block and the uncached per-turn block.
   *
   * ⚠️ THE ORDER IS THE WHOLE POINT. Anthropic matches an exact byte PREFIX, so a block
   * that changes every turn placed in front of one that doesn't makes the second
   * uncacheable. That is precisely what shipped: the entire context section rode in one
   * "volatile" message ahead of the history breakpoint, so 151 of 151 Opus turns paid a
   * cache WRITE (median 34,018 tokens, at a premium) and the history breakpoint never once
   * hit. Cache writes were 53% of all LLM spend. Cached blocks must come first, and the
   * uncached one must be last before the messages.
   */
  it("gives the conversation-stable half its own breakpoint, ahead of the volatile one", async () => {
    mockStreamText.mockReset().mockImplementation(() => makeResult());
    for await (const _ of chatStreamUnified({
      message: "hi",
      history: [],
      systemPrompt: { stable: "STABLE", convStable: "CONV_STABLE", volatile: "VOLATILE" },
      tools: {},
      mode: "converse",
    })) {
      // drain
    }
    const systems = mockStreamText.mock.calls[0][1].messages.filter((m) => m.role === "system");
    expect(systems.map((m) => m.content)).toEqual(["STABLE", "CONV_STABLE", "VOLATILE"]);
    expect(systems[0].providerOptions.anthropic.cacheControl.ttl).toBe(PROMPT_CACHE_TTL);
    expect(systems[1].providerOptions.anthropic.cacheControl.ttl).toBe(PROMPT_CACHE_TTL);
    // The last system block must stay uncached, or there is nothing left to rebuild
    // per turn and every turn invalidates the block behind it anyway.
    expect(systems[2].providerOptions).toBeUndefined();
  });

  /**
   * ⚠️ ANTHROPIC ALLOWS FOUR CACHE BREAKPOINTS AND FAILS SILENTLY PAST THAT — it keeps the
   * LAST four, so a fifth does not error, it quietly drops the EARLIEST one. The earliest
   * is the tool schemas: the biggest, most static block we send. The symptom would be
   * ~24k tokens re-writing at 2x on every turn with nothing in the code looking wrong.
   * Adding a breakpoint means removing one.
   */
  it("never sends more than Anthropic's four cache breakpoints", async () => {
    mockStreamText.mockReset().mockImplementation(() => makeResult());
    for await (const _ of chatStreamUnified({
      message: "hi",
      history: [{ role: "user", content: "earlier" }, { role: "assistant", content: "reply" }],
      systemPrompt: { stable: "STABLE", convStable: "CONV_STABLE", volatile: "VOLATILE" },
      tools: { alpha: { description: "a" }, beta: { description: "b" } },
      mode: "converse",
      groundingBlock: "GROUNDING",
    })) {
      // drain
    }
    const opts = mockStreamText.mock.calls[0][1];
    const marked = (o) => Boolean(o?.anthropic?.cacheControl);
    const count =
      opts.messages.filter((m) => marked(m.providerOptions)).length
      + Object.values(opts.tools).filter((t) => marked(t.providerOptions)).length;
    expect(count).toBe(4);
  });

  it("falls back to a plain system string when the kill switch is off", async () => {
    const opts = await optionsFor("false");
    expect(opts.system).toBe("SYSTEM_PROMPT_BODY");
    expect(opts.messages[0].role).not.toBe("system");
  });
});
