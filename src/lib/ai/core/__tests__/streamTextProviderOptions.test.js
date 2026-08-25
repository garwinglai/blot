import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * `providerOptionsFor` on the stream path must OVERLAY, not replace.
 *
 * generateObjectWithFallback's version of this hook assigns
 * `providerOptions: providerOptionsFor(key) || undefined` outright. Copying that
 * here would be a silent billing bug rather than a visible failure: gpt-5.2 and
 * o4-mini carry `openrouter.usage.include`, which is the ONLY thing
 * costFromProviderMetadata can read to bill OpenRouter at its reported cost. Drop
 * it and every OpenRouter fallback turn quietly reprices onto our own estimate
 * table, with no error anywhere.
 *
 * These tests assert on the composed `providerOptions` that reaches streamText,
 * because that is the seam where the mistake would happen.
 */

const streamTextSpy = vi.fn();

vi.mock("ai", () => ({
  streamText: (...args) => {
    streamTextSpy(...args);
    return {
      // One real event, because the router only COMMITS to a candidate once it
      // yields a non-error part. An empty stream reads as "failed before any
      // output", so it would walk the whole chain and we'd be asserting on the
      // last model instead of the one we asked for.
      fullStream: (async function* () {
        yield { type: "text-delta", text: "x" };
      })(),
      usage: Promise.resolve({}),
      totalUsage: Promise.resolve({}),
      response: Promise.resolve({}),
      providerMetadata: Promise.resolve({}),
      finishReason: Promise.resolve("stop"),
      text: Promise.resolve(""),
      reasoningText: Promise.resolve(""),
      reasoningDetails: Promise.resolve([]),
      steps: Promise.resolve([]),
      warnings: Promise.resolve([]),
      request: Promise.resolve({}),
      content: Promise.resolve([]),
      sources: Promise.resolve([]),
      files: Promise.resolve([]),
      toolCalls: Promise.resolve([]),
      toolResults: Promise.resolve([]),
    };
  },
  stepCountIs: (n) => n,
}));

const { streamTextWithFallback } = await import("../router");
const { MODELS } = await import("../modelRegistry");

/** Drain the wrapped stream so the candidate is actually constructed. */
async function drain(result) {
  for await (const part of result.fullStream) void part;
}

function optionsPassedFor(modelKey) {
  const call = streamTextSpy.mock.calls.find(([args]) => args.model === MODELS[modelKey].model);
  return call?.[0];
}

beforeEach(() => streamTextSpy.mockClear());

describe("streamTextWithFallback — providerOptionsFor", () => {
  it("keeps a candidate's other provider namespaces when the hook names only one", async () => {
    const { result } = streamTextWithFallback(
      "chat",
      {
        messages: [{ role: "user", content: "hi" }],
        // The real shape: our hook speaks only for the Anthropic models.
        providerOptionsFor: (key) =>
          key === "claude-sonnet" ? { anthropic: { thinking: { type: "adaptive" } } } : null,
      },
      // Force the OpenRouter model so its registry options are the ones under test.
      "gpt-5.2",
    );
    await drain(result);

    const sent = optionsPassedFor("gpt-5.2");
    expect(sent).toBeDefined();
    // The guard: usage accounting must still be on the wire for OpenRouter.
    expect(sent.providerOptions?.openrouter?.usage).toEqual({ include: true });
    expect(sent.providerOptions?.openrouter?.reasoning).toBeDefined();
  });

  it("applies the hook's block to the model it names", async () => {
    const { result } = streamTextWithFallback(
      "chat",
      {
        messages: [{ role: "user", content: "hi" }],
        providerOptionsFor: (key) =>
          key === "claude-sonnet"
            ? { anthropic: { thinking: { type: "adaptive" }, effort: "max" } }
            : null,
      },
      "claude-sonnet",
    );
    await drain(result);

    const sent = optionsPassedFor("claude-sonnet");
    expect(sent.providerOptions.anthropic.thinking).toEqual({ type: "adaptive" });
    expect(sent.providerOptions.anthropic.effort).toBe("max");
  });

  it("wins over the registry on a no-tools call, not just a tool-bearing one", async () => {
    // Regression. mergeProviderOptions flips precedence on `hasTools`: the caller
    // wins with tools, the registry wins without. Applying the hook before that
    // merge meant a no-tools call (the no-output retry) silently got the registry's
    // bare `{thinking: adaptive}` and lost the turn's effort — working on the path
    // that was eyeballed and broken on the one that wasn't.
    const { result } = streamTextWithFallback(
      "chat",
      {
        messages: [{ role: "user", content: "hi" }], // no `tools` key on purpose
        providerOptionsFor: () => ({ anthropic: { thinking: { type: "adaptive" }, effort: "max" } }),
      },
      "claude-sonnet",
    );
    await drain(result);
    expect(optionsPassedFor("claude-sonnet").providerOptions.anthropic.effort).toBe("max");
  });

  it("does not leak providerOptionsFor into the SDK call", async () => {
    const { result } = streamTextWithFallback(
      "chat",
      { messages: [{ role: "user", content: "hi" }], providerOptionsFor: () => null },
      "claude-sonnet",
    );
    await drain(result);
    // It is a router concern. streamText would ignore it, but an unknown key in the
    // request is exactly the class of thing that starts 400ing after an SDK bump.
    expect(optionsPassedFor("claude-sonnet")).not.toHaveProperty("providerOptionsFor");
  });

  it("falls back to registry defaults when no hook is passed at all", async () => {
    const { result } = streamTextWithFallback(
      "chat",
      { messages: [{ role: "user", content: "hi" }] },
      "claude-sonnet",
    );
    await drain(result);
    // Sonnet's registry entry carries adaptive thinking, so a caller that says
    // nothing still gets the correct dialect rather than no thinking.
    expect(optionsPassedFor("claude-sonnet").providerOptions.anthropic.thinking)
      .toEqual({ type: "adaptive" });
  });

  it("lets a caller's static providerOptions and the hook coexist", async () => {
    const { result } = streamTextWithFallback(
      "chat",
      {
        messages: [{ role: "user", content: "hi" }],
        providerOptions: { openrouter: { usage: { include: true } } },
        providerOptionsFor: () => ({ anthropic: { thinking: { type: "adaptive" } } }),
      },
      "claude-sonnet",
    );
    await drain(result);
    const sent = optionsPassedFor("claude-sonnet");
    expect(sent.providerOptions.anthropic.thinking).toEqual({ type: "adaptive" });
    expect(sent.providerOptions.openrouter).toEqual({ usage: { include: true } });
  });
});
