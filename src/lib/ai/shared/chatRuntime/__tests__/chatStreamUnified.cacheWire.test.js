/**
 * WIRE-LEVEL proof that the prompt cache breakpoints actually reach Anthropic.
 *
 * The sibling test (chatStreamUnified.cache.test.js) asserts what we hand the AI
 * SDK. That is necessary and not sufficient: `providerOptions` is an opaque
 * passthrough, so a wrong key, a wrong nesting, a tool shape the SDK drops, or a
 * TTL the provider rejects would all leave those assertions GREEN while the
 * request on the wire carries no cache_control at all — and a cache that silently
 * does nothing looks exactly like a cache that works, right up until the bill.
 *
 * That failure mode is the whole reason this file exists. It runs the REAL
 * @ai-sdk/anthropic provider with a fake `fetch`, captures the JSON body the
 * provider built, and asserts on the actual `cache_control` markers Anthropic
 * would receive. No network, no key, no cost.
 */

import { describe, it, expect, vi } from "vitest";
import { createAnthropic } from "@ai-sdk/anthropic";
import { streamText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { PROMPT_CACHE_TTL } from "@/lib/billing/creditConfig";

const mockStreamText = vi.fn();
vi.mock("@/lib/ai/core", () => ({
  streamTextWithFallback: (...args) => mockStreamText(...args),
}));

import { chatStreamUnified } from "../chatStreamUnified";

/** A no-op SSE stream, so the provider's response parser has something valid. */
function sseResponse() {
  const events = [
    { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-4-6", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 1 } },
    { type: "message_stop" },
  ];
  const body = new ReadableStream({
    start(c) {
      for (const e of events) c.enqueue(new TextEncoder().encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

/**
 * Run one chat turn through chatStreamUnified to get the exact options it builds,
 * then push those options through the real Anthropic provider and return the
 * request body it would have POSTed.
 */
async function wireBodyFor({ systemPrompt, tools }) {
  mockStreamText.mockReset().mockImplementation(() => ({
    result: {
      fullStream: (async function* () { yield { type: "text-delta", text: "ok" }; })(),
      usage: Promise.resolve({ inputTokens: 1, outputTokens: 1 }),
    },
  }));

  for await (const _ of chatStreamUnified({
    message: "and the budget?",
    history: [
      { role: "user", content: "x".repeat(400) },
      { role: "assistant", content: "y".repeat(400) },
    ],
    systemPrompt,
    tools,
    mode: "converse",
  })) {
    // drain
  }
  const opts = mockStreamText.mock.calls[0][1];

  let captured = null;
  const anthropic = createAnthropic({
    apiKey: "test-key",
    fetch: async (_url, init) => {
      captured = JSON.parse(init.body);
      return sseResponse();
    },
  });

  const result = streamText({
    model: anthropic("claude-sonnet-4-6"),
    system: opts.system,
    messages: opts.messages,
    ...(opts.tools ? { tools: opts.tools, stopWhen: stepCountIs(1) } : {}),
    providerOptions: opts.providerOptions,
  });
  for await (const _ of result.fullStream) {
    // drain so the request is actually issued
  }
  return captured;
}

const TOOLS = {
  alpha: tool({ description: "first", inputSchema: z.object({ a: z.string() }), execute: async () => "" }),
  omega: tool({ description: "last", inputSchema: z.object({ b: z.string() }), execute: async () => "" }),
};

describe("prompt cache — what Anthropic actually receives", () => {
  it("marks the tools, the stable system block, and the conversation", async () => {
    const body = await wireBodyFor({
      systemPrompt: { stable: "S".repeat(400), volatile: "V".repeat(200) },
      tools: TOOLS,
    });

    // 1. TOOLS — the breakpoint sits on the LAST tool, so it covers every schema
    //    above it. This is the 27k-token block and the one most at risk of being
    //    silently dropped, because tools travel a different path than messages.
    const lastTool = body.tools[body.tools.length - 1];
    expect(lastTool.name).toBe("omega");
    expect(lastTool.cache_control).toEqual({ type: "ephemeral", ttl: PROMPT_CACHE_TTL });
    expect(body.tools[0].cache_control).toBeUndefined();

    // 2. SYSTEM — two text blocks, and ONLY the stable one is cached. If these
    //    ever merge into one block the volatile half starts invalidating the
    //    stable half again, which is the exact bug this design removed.
    expect(body.system).toHaveLength(2);
    expect(body.system[0].text).toBe("S".repeat(400));
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral", ttl: PROMPT_CACHE_TTL });
    expect(body.system[1].text).toBe("V".repeat(200));
    expect(body.system[1].cache_control).toBeUndefined();

    // 3. CONVERSATION — the last message carries a breakpoint, so next turn reads
    //    this whole exchange from cache instead of re-sending it.
    const lastMsg = body.messages[body.messages.length - 1];
    const lastPart = lastMsg.content[lastMsg.content.length - 1];
    expect(lastPart.cache_control).toEqual({ type: "ephemeral", ttl: PROMPT_CACHE_TTL });

    // Anthropic hard-caps cache breakpoints at 4 and IGNORES any beyond it, so
    // going over would silently drop whichever one lost the race.
    const all = JSON.stringify(body).match(/"cache_control"/g) || [];
    expect(all.length).toBeLessThanOrEqual(4);
  });

  /**
   * The conversation-stable block is the fourth breakpoint, and the reason it exists is
   * that the old two-way split put a per-turn block in front of the conversation's
   * breakpoint — which Anthropic's exact-prefix matching then made unreachable. 151 of
   * 151 Opus turns paid a cache WRITE, median 34,018 tokens, and turn ONE paid 18,235
   * with no history to write at all.
   *
   * ⚠️ ASSERTED ON THE WIRE, NOT ON providerOptions. That field is an opaque passthrough:
   * ordinary assertions about it stay green while the request Anthropic actually receives
   * carries nothing. Only the serialised body proves a breakpoint exists.
   *
   * ⚠️ AND FOUR IS THE CAP, WHICH IS WHY THIS COUNTS THEM. Anthropic does not error on a
   * fifth — it keeps the last four and silently drops the EARLIEST, which here is the
   * tool schemas: the biggest, most static block we send. The symptom would be ~24k
   * tokens re-writing every turn with nothing in the code looking wrong.
   */
  it("puts the conversation-stable block on the wire as its own breakpoint", async () => {
    const body = await wireBodyFor({
      systemPrompt: {
        stable: "S".repeat(400),
        convStable: "C".repeat(400),
        volatile: "V".repeat(400),
      },
      tools: TOOLS,
    });

    expect(body.system).toHaveLength(3);
    expect(body.system.map((b) => b.text[0])).toEqual(["S", "C", "V"]);
    // Cached: holds across conversations, and holds for this conversation.
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral", ttl: PROMPT_CACHE_TTL });
    expect(body.system[1].cache_control).toEqual({ type: "ephemeral", ttl: PROMPT_CACHE_TTL });
    // Uncached, and LAST — a cached block behind it could never be reached.
    expect(body.system[2].cache_control).toBeUndefined();

    // tools + stable + convStable + conversation. Exactly at the cap, none to spare.
    const all = JSON.stringify(body).match(/"cache_control"/g) || [];
    expect(all.length).toBe(4);
  });

  it("sends the TTL the pricing table bills for", async () => {
    const body = await wireBodyFor({
      systemPrompt: { stable: "S".repeat(400), volatile: "" },
      tools: TOOLS,
    });
    for (const m of JSON.stringify(body).matchAll(/"ttl":"([^"]+)"/g)) {
      expect(m[1]).toBe(PROMPT_CACHE_TTL);
    }
  });

  // A plain-string prompt is still legal (the creative-phase path uses one) and
  // must not lose its breakpoint.
  it("still caches a plain-string system prompt", async () => {
    const body = await wireBodyFor({ systemPrompt: "P".repeat(400), tools: TOOLS });
    expect(body.system).toHaveLength(1);
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral", ttl: PROMPT_CACHE_TTL });
  });

  // The kill switch has to actually kill it — otherwise there is no way to turn
  // caching off if Anthropic changes the rules under us.
  it("sends no cache_control at all when the kill switch is off", async () => {
    process.env.PROMPT_CACHE_ENABLED = "false";
    try {
      const body = await wireBodyFor({
        systemPrompt: { stable: "S".repeat(400), volatile: "V".repeat(200) },
        tools: TOOLS,
      });
      expect(JSON.stringify(body)).not.toContain("cache_control");
    } finally {
      delete process.env.PROMPT_CACHE_ENABLED;
    }
  });
});
