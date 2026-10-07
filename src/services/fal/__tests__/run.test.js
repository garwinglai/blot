import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the fal client so no real network / FAL_KEY is needed. The hoisted
// mock fn is reconfigured per test to simulate success / transient / fatal.
const { mockSubscribe } = vi.hoisted(() => ({ mockSubscribe: vi.fn() }));
vi.mock("../client", () => ({ getFalClient: () => ({ subscribe: mockSubscribe }) }));

// Mock the DB event logger so failures don't hit the real admin Supabase client,
// and so we can assert what gets persisted for us to review.
const { mockLogEvent } = vi.hoisted(() => ({ mockLogEvent: vi.fn() }));
vi.mock("@/lib/utils/eventLog", () => ({ logEvent: mockLogEvent }));

import { runFalOp, extractImageUrl, extractImageMeta } from "../run";

beforeEach(() => {
  mockSubscribe.mockReset();
  mockLogEvent.mockReset();
});

describe("runFalOp", () => {
  it("happy path → { ok: true, data }", async () => {
    mockSubscribe.mockResolvedValue({ data: { images: [{ url: "https://x/o.png" }] } });
    const r = await runFalOp({ op: "edit", input: { prompt: "x", image_urls: ["u"] } });
    expect(r.ok).toBe(true);
    expect(r.data.images[0].url).toBe("https://x/o.png");
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
  });

  it("retries a transient 503 then succeeds", async () => {
    const err = new Error("upstream"); err.status = 503;
    mockSubscribe
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce({ data: { image: { url: "https://x/ok.png" } } });
    const r = await runFalOp({ op: "remove_bg", input: { image_url: "u" }, maxRetries: 2 });
    expect(r.ok).toBe(true);
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
  });

  it("retries exhausted → normalized { ok: false, error, suggestion }", async () => {
    const err = new Error("server boom"); err.status = 500;
    mockSubscribe.mockRejectedValue(err);
    const r = await runFalOp({ op: "edit", input: {}, maxRetries: 1 });
    expect(r.ok).toBe(false);
    expect(typeof r.error).toBe("string");
    expect(typeof r.suggestion).toBe("string");
    expect(mockSubscribe).toHaveBeenCalledTimes(2); // attempt 0 + 1 retry
  });

  it("timeout → normalized { ok: false } (and does not hang)", async () => {
    mockSubscribe.mockImplementation(() => new Promise(() => {})); // never resolves
    const r = await runFalOp({ op: "edit", input: {}, timeoutMs: 20, maxRetries: 0 });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too long/i);
  });

  it("OUR timeout never resubmits: Fal is still running (and billing) the first job", async () => {
    mockSubscribe.mockImplementation(() => new Promise(() => {}));
    const r = await runFalOp({ op: "edit", input: {}, timeoutMs: 20, maxRetries: 2 });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too long/i);
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
  });

  it("a network timeout from the client still retries (the job may never have reached Fal)", async () => {
    mockSubscribe
      .mockRejectedValueOnce(new Error("connect ETIMEDOUT"))
      .mockResolvedValueOnce({ data: { image: { url: "https://x/ok.png" } } });
    const r = await runFalOp({ op: "edit", input: {}, maxRetries: 2 });
    expect(r.ok).toBe(true);
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
  });

  it("fatal 4xx (not 429) does NOT retry", async () => {
    const err = new Error("bad request"); err.status = 400;
    mockSubscribe.mockRejectedValue(err);
    const r = await runFalOp({ op: "edit", input: {}, maxRetries: 2 });
    expect(r.ok).toBe(false);
    expect(mockSubscribe).toHaveBeenCalledTimes(1); // no retries on 400
  });

  it("unknown op throws (loud, not silent)", async () => {
    await expect(runFalOp({ op: "nope", input: {} })).rejects.toThrow(/Unknown op/);
  });

  it("fatal 422 → simple user message + full reason persisted to event_logs", async () => {
    const err = new Error("Unprocessable Entity");
    err.status = 422;
    err.requestId = "req-abc-123";
    // The real reason lives here — what the console log used to truncate to [Array]/[Object].
    err.fieldErrors = [
      { loc: ["body"], msg: "Could not generate images with the given prompts and images.", type: "invalid_request" },
    ];
    mockSubscribe.mockRejectedValue(err);

    const r = await runFalOp({
      op: "edit",
      input: { prompt: "make an ad for this", image_urls: ["u1", "u2"] },
      maxRetries: 0,
    });

    // User side: simple, and for a fatal error points to support (not "keep retrying").
    expect(r.ok).toBe(false);
    expect(r.suggestion).toMatch(/reach out to support/i);
    expect(mockSubscribe).toHaveBeenCalledTimes(1); // 422 is not retried

    // Our side: the full technical reason is captured in event_logs.
    expect(mockLogEvent).toHaveBeenCalledTimes(1);
    const logged = mockLogEvent.mock.calls[0][0];
    expect(logged.level).toBe("error");
    expect(logged.source).toBe("fal");
    expect(logged.eventType).toBe("fal.edit_failed");
    expect(logged.context.status).toBe(422);
    expect(logged.context.request_id).toBe("req-abc-123");
    expect(logged.context.field_errors).toEqual(err.fieldErrors);
    expect(logged.context.image_count).toBe(2);
    expect(logged.context.prompt).toBe("make an ad for this");
  });
});


describe("extractImageUrl", () => {
  it("reads { image: { url } }", () => {
    expect(extractImageUrl({ image: { url: "a" } })).toBe("a");
  });
  it("reads { images: [{ url }] }", () => {
    expect(extractImageUrl({ images: [{ url: "b" }] })).toBe("b");
  });
  it("returns null when neither present", () => {
    expect(extractImageUrl({})).toBeNull();
    expect(extractImageUrl(null)).toBeNull();
  });
});

describe("extractImageMeta", () => {
  it("reads dims from { images: [{ width, height }] }", () => {
    expect(extractImageMeta({ images: [{ url: "b", width: 1024, height: 1280 }] })).toEqual({
      width: 1024,
      height: 1280,
    });
  });
  it("reads dims from { image: { width, height } }", () => {
    expect(extractImageMeta({ image: { url: "a", width: 1024, height: 1024 } })).toEqual({
      width: 1024,
      height: 1024,
    });
  });
  it("rounds fractional dims and rejects non-positive values", () => {
    expect(extractImageMeta({ images: [{ url: "a", width: 1024.6, height: 0 }] })).toEqual({
      width: 1025,
      height: null,
    });
  });
  it("returns nulls when dims are absent", () => {
    expect(extractImageMeta({ images: [{ url: "a" }] })).toEqual({ width: null, height: null });
    expect(extractImageMeta(null)).toEqual({ width: null, height: null });
  });
});
