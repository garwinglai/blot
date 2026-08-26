import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The 2026-08-24 outage was NOT the schema 400 on its own — a 400 should have cost a
 * few seconds and dropped straight to reason(). What made it an outage is that
 * `streamObject` resolves/rejects `result.object` ONLY from the stream's `finish`
 * chunk. An error raised before the first token produces no finish chunk, so that
 * promise never settles: `await result.object` hung until Vercel killed the function
 * at 300s. The fallback never ran, the client got no `done` and no `error`, and the
 * Report tab showed "No report yet" with no reason.
 *
 * These tests reproduce that exact SDK shape (a stream that ends, an `object` promise
 * that never settles, an error delivered only to `onError`). Each has a real timeout:
 * if streamReason ever waits on the stream again, they fail by hanging rather than
 * passing on a technicality.
 */

const streamObject = vi.fn();
const generateObjectWithFallback = vi.fn();

vi.mock("ai", () => ({ streamObject: (...a) => streamObject(...a) }));
vi.mock("@/lib/ai/core/router", () => ({
  streamObject: undefined,
  generateObjectWithFallback: (...a) => generateObjectWithFallback(...a),
  resolveModelConfig: () => ({ key: "claude-opus", config: { model: "test-model" } }),
}));
vi.mock("@/lib/billing/credits", () => ({ recordLLMUsage: vi.fn() }));

const { streamReason } = await import("../reason");

const FACTS = { status: "ok", campaign_state: "active" };
const NEVER = new Promise(() => {}); // the promise that never settles — the whole bug

/** A streamObject result shaped exactly like the failure: stream ends, object hangs. */
function deadStream({ error, capturedOnError }) {
  return {
    partialObjectStream: (async function* () {})(), // opens and closes with nothing
    object: NEVER,
    usage: NEVER,
    _fire: () => capturedOnError({ error }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  generateObjectWithFallback.mockResolvedValue({
    object: {
      composite_health: "warning",
      // No `headline` field: the model writes ONE composition and coerce() lifts the opening
      // paragraph out of it (see splitRead). The fixtures below are shaped the way the model
      // actually replies now, so these tests keep exercising the real path.
      body: "Fallback read\n\nwritten by reason()",
      recommendations: [],
      advisories: [],
      worklist: [],
      plan_update: { thesis_status: null, phase: null, decided: [], watching_for: [] },
    },
    usage: {},
  });
});

describe("streamReason — a provider error must not cost the whole function budget", () => {
  it("falls back to reason() when the stream dies before the first token", async () => {
    const err = Object.assign(new Error("Schemas contains too many optional parameters (25)"), { statusCode: 400 });
    streamObject.mockImplementation(({ onError }) => {
      const r = deadStream({ error: err, capturedOnError: onError });
      queueMicrotask(r._fire); // the SDK reports it out-of-band, exactly like the real 400
      return r;
    });

    const partials = [];
    const result = await streamReason(FACTS, {}, (p) => partials.push(p));

    expect(result.ok).toBe(true);
    expect(result.analysis.headline).toBe("Fallback read");
    expect(result.analysis.body).toBe("written by reason()");
    expect(generateObjectWithFallback).toHaveBeenCalled();
    // The fallback's finished read is emitted once, so the UI is not left mid-write.
    expect(partials.at(-1)?.headline).toBe("Fallback read");
  }, 5000);

  it("does not wait on a stream that stalls after it has started writing", async () => {
    streamObject.mockImplementation(({ onError }) => ({
      partialObjectStream: (async function* () {
        yield { body: "half a thought" };
      })(),
      object: NEVER, // wrote, then went quiet forever
      usage: NEVER,
      _: queueMicrotask(() => onError({ error: new Error("stream stalled") })),
    }));

    const result = await streamReason(FACTS, {}, () => {});
    expect(result.ok).toBe(true);
    expect(result.analysis.headline).toBe("Fallback read");
  }, 5000);

  it("reports the failure honestly when the fallback ALSO fails", async () => {
    streamObject.mockImplementation(({ onError }) => {
      const r = deadStream({ error: new Error("400 bad schema"), capturedOnError: onError });
      queueMicrotask(r._fire);
      return r;
    });
    generateObjectWithFallback.mockRejectedValue(new Error("400 bad schema"));

    const result = await streamReason(FACTS, {}, () => {});
    // ok:false is what makes analyzeCampaign persist the honest "couldn't finish reading"
    // card instead of returning nothing at all. Silence is the one unacceptable outcome.
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/bad schema/);
  }, 5000);

  it("still streams and returns the live read when nothing goes wrong", async () => {
    streamObject.mockReturnValue({
      partialObjectStream: (async function* () {
        yield { body: "Live read" };
        yield { body: "Live read\n\nstreamed" };
      })(),
      object: Promise.resolve({
        composite_health: "healthy", body: "Live read\n\nstreamed",
        recommendations: [], advisories: [], worklist: [],
        plan_update: { thesis_status: null, phase: null, decided: [], watching_for: [] },
      }),
      usage: Promise.resolve({}),
    });

    const partials = [];
    const result = await streamReason(FACTS, {}, (p) => partials.push(p));

    expect(result.ok).toBe(true);
    expect(result.analysis.headline).toBe("Live read");
    expect(result.analysis.body).toBe("streamed");
    expect(partials).toHaveLength(2);
    expect(generateObjectWithFallback).not.toHaveBeenCalled(); // no needless second call
  }, 5000);
});
