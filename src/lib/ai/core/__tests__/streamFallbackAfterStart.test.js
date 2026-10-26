import { describe, it, expect, vi } from "vitest";

/**
 * Dogfood 2026-10-26: the chat model 404'd right after the SDK's "start" event, "start" had
 * already committed the stream, and the turn came back blank with healthy models behind it.
 * Each call to streamText here is the next model in the chain; `scripts` says what each emits.
 */
const scripts = [];
vi.mock("ai", () => ({
  streamText: () => {
    const parts = scripts.shift() || [];
    const settled = Promise.resolve({});
    return {
      fullStream: (async function* () { for (const p of parts) yield p; })(),
      usage: settled, totalUsage: settled, response: settled, providerMetadata: settled,
      finishReason: Promise.resolve("stop"), text: Promise.resolve(""), steps: Promise.resolve([]),
    };
  },
}));

const { streamTextWithFallback } = await import("../router");

const notFound = Object.assign(new Error("Not Found"), { statusCode: 404 });
const collect = async (result) => { const out = []; for await (const p of result.result.fullStream) out.push(p); return out; };

describe("the stream falls back past a model that fails right after starting", () => {
  it("drops the dead model's start and serves the next model", async () => {
    scripts.push(
      [{ type: "start" }, { type: "error", error: notFound }],
      [{ type: "start" }, { type: "text-delta", text: "hi" }],
    );
    const parts = await collect(streamTextWithFallback("chat", { messages: [] }));
    expect(parts.map((p) => p.type)).toEqual(["start", "text-delta"]);
    expect(parts.some((p) => p.type === "error")).toBe(false);
  });

  it("still passes a bad request through instead of trying every model", async () => {
    const bad = Object.assign(new Error("prompt too long"), { statusCode: 400 });
    scripts.length = 0;
    scripts.push([{ type: "start" }, { type: "error", error: bad }], [{ type: "text-delta", text: "never" }]);
    const parts = await collect(streamTextWithFallback("chat", { messages: [] }));
    expect(parts.map((p) => p.type)).toEqual(["start", "error"]);
  });
});
