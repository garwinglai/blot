/**
 * The queued run, where every branch is a money decision.
 *
 * A video takes minutes and Fal's queue depth is not ours to control. `fal.subscribe` couples
 * "is it done" to "am I still here", so when the request hits its ceiling the clip is abandoned
 * mid-render: Fal bills us, the user is refunded and told to try again, and the retry pays for a
 * clip that already exists. That happened three times in one afternoon live on 2026-08-12,
 * twice on a FIVE second clip — the duration was never the problem, the coupling was.
 *
 * So the branch table below is the whole point, and each row costs real money if it is wrong:
 *
 *   submit fails        → refund (nothing was queued)
 *   Fal says FAILED     → refund (the render is dead)
 *   budget runs out     → DO NOT REFUND, hand the handle back (the clip is coming)
 *   poll blips          → keep waiting (a network error is not a failed render)
 *   completes           → ok, with the data
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSubmit, mockStatus, mockResult } = vi.hoisted(() => ({
  mockSubmit: vi.fn(), mockStatus: vi.fn(), mockResult: vi.fn(),
}));
vi.mock("../client", () => ({
  getFalClient: () => ({ queue: { submit: mockSubmit, status: mockStatus, result: mockResult } }),
}));
vi.mock("@/lib/utils/eventLog", () => ({ logEvent: vi.fn() }));

const { mockReserve, mockRefund } = vi.hoisted(() => ({ mockReserve: vi.fn(), mockRefund: vi.fn() }));
vi.mock("@/lib/billing/credits", () => ({
  reserveGeneration: mockReserve,
  refundGeneration: mockRefund,
  getCredits: vi.fn(async () => ({ plan: "pro", spendable: 100, purchasedLeft: 0 })),
}));

import { runFalOpQueued, collectFalOp } from "../run";

const SLUG = "fal-ai/kling-video/o1/reference-to-video";
const meter = { userId: "u1", supabase: {}, action: "video", metadata: {} };
const args = (over = {}) => ({
  op: "reference_reel", slug: SLUG, input: { prompt: "a shot", duration: "5" },
  meter, budgetMs: 60, pollMs: 1, ...over,
});

beforeEach(() => {
  mockSubmit.mockReset(); mockStatus.mockReset(); mockResult.mockReset();
  mockReserve.mockReset(); mockRefund.mockReset();
  mockReserve.mockResolvedValue({ ok: true, fromSub: 560, fromRollover: 0, reservationId: "res_1" });
  mockSubmit.mockResolvedValue({ request_id: "req_1" });
});

describe("a render that finishes in time", () => {
  it("returns the data and keeps the charge", async () => {
    mockStatus.mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockResolvedValue({ data: { video: { url: "https://fal.media/c.mp4" } } });
    const out = await runFalOpQueued(args());
    expect(out.ok).toBe(true);
    expect(out.data.video.url).toBe("https://fal.media/c.mp4");
    expect(mockRefund).not.toHaveBeenCalled();
  });
});

describe("a render that outlives the request", () => {
  /**
   * ⚠️ THE ONE THAT WAS COSTING MONEY. The clip is rendering and already reserved, so refunding
   * here would give back credits for a clip Fal bills us for — and nothing would ever collect it.
   */
  it("hands the handle back and does NOT refund", async () => {
    mockStatus.mockResolvedValue({ status: "IN_PROGRESS" });
    const out = await runFalOpQueued(args());
    expect(out.ok).toBe(false);
    expect(out.handedOff).toBe(true);
    expect(mockRefund).not.toHaveBeenCalled();
  });

  it("carries everything the collector needs", async () => {
    mockStatus.mockResolvedValue({ status: "IN_QUEUE" });
    const out = await runFalOpQueued(args());
    expect(out.requestId).toBe("req_1");
    expect(out.slug).toBe(SLUG);
    // The reservation travels with the handle: the refund happens in a cron minutes later,
    // in another process, and has to know which pools to give back to.
    expect(out.reservedSplit).toEqual({ fromSub: 560, fromRollover: 0, reservationId: "res_1" });
  });

  it("submits exactly once, however long the wait", async () => {
    mockStatus.mockResolvedValue({ status: "IN_PROGRESS" });
    await runFalOpQueued(args({ budgetMs: 30, pollMs: 1 }));
    expect(mockSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("things that really did fail", () => {
  it("refunds when the submit never landed", async () => {
    mockSubmit.mockRejectedValue(new Error("fetch failed"));
    const out = await runFalOpQueued(args());
    expect(out.ok).toBe(false);
    expect(out.handedOff).toBeUndefined();
    expect(mockRefund).toHaveBeenCalledTimes(1);
  });

  it("refunds when Fal accepts the job but names no request", async () => {
    mockSubmit.mockResolvedValue({});
    const out = await runFalOpQueued(args());
    expect(out.ok).toBe(false);
    expect(mockRefund).toHaveBeenCalledTimes(1);
  });

  it("refunds when Fal reports the render failed", async () => {
    mockStatus.mockResolvedValue({ status: "FAILED", error: "content policy" });
    const out = await runFalOpQueued(args());
    expect(out.ok).toBe(false);
    expect(out.handedOff).toBeUndefined();
    expect(mockRefund).toHaveBeenCalledTimes(1);
  });

  it("never spends Fal money when the credits were refused", async () => {
    mockReserve.mockResolvedValue({ ok: false });
    const out = await runFalOpQueued(args());
    expect(out.ok).toBe(false);
    expect(mockSubmit).not.toHaveBeenCalled();
  });
});

describe("a poll that fails is not a render that failed", () => {
  /**
   * ⚠️ A DNS blip took down a render live. If a failed STATUS CHECK were read as a failed
   * render, we would refund a clip that is still coming and never fetch it.
   */
  it("keeps waiting through a network blip, then completes", async () => {
    mockStatus
      .mockRejectedValueOnce(new Error("getaddrinfo ENOTFOUND"))
      .mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockResolvedValue({ data: { video: { url: "https://fal.media/c.mp4" } } });
    const out = await runFalOpQueued(args({ budgetMs: 200, pollMs: 1 }));
    expect(out.ok).toBe(true);
    expect(mockRefund).not.toHaveBeenCalled();
  });

  it("hands off rather than refunding when the result will not come back", async () => {
    mockStatus.mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockRejectedValue(new Error("socket hang up"));
    const out = await runFalOpQueued(args());
    // The clip EXISTS at Fal — fetch it later rather than paying again for it.
    expect(out.handedOff).toBe(true);
    expect(mockRefund).not.toHaveBeenCalled();
  });
});

/**
 * ⚠️ "COMPLETED" DOES NOT MEAN IT WORKED, and this is the trap the type definitions gave away:
 * the queue's status union is IN_QUEUE | IN_PROGRESS | COMPLETED. There is NO failed state. So a
 * shot the model refuses — content policy, a rejected field — reports COMPLETED and only throws
 * when its result is fetched.
 *
 * Read every such throw as transient (the obvious first cut) and a dead render is swept forever
 * with the user's credits still held. Read every throw as dead and we refund clips Fal has
 * already rendered and billed us for. The line is the HTTP status.
 */
describe("a refusal disguised as a completed render", () => {
  const refusal = (status) => Object.assign(new Error("Unprocessable Entity"), { status });

  it("refunds a 422 content refusal instead of waiting on it forever", async () => {
    mockStatus.mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockRejectedValue(refusal(422));
    const out = await runFalOpQueued(args());
    expect(out.ok).toBe(false);
    expect(out.handedOff).toBeUndefined();
    expect(mockRefund).toHaveBeenCalledTimes(1);
  });

  it("treats a rate limit as transient, not as a refusal", async () => {
    mockStatus.mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockRejectedValue(refusal(429));
    const out = await runFalOpQueued(args());
    expect(out.handedOff).toBe(true);
    expect(mockRefund).not.toHaveBeenCalled();
  });

  it("treats a 5xx as transient, since the clip is still there", async () => {
    mockStatus.mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockRejectedValue(refusal(503));
    expect((await runFalOpQueued(args())).handedOff).toBe(true);
    expect(mockRefund).not.toHaveBeenCalled();
  });

  it("reports the refusal to the sweeper too, so it stops sweeping it", async () => {
    mockStatus.mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockRejectedValue(refusal(422));
    expect((await collectFalOp({ slug: SLUG, requestId: "req_1" })).status).toBe("failed");
  });

  it("keeps sweeping when the result fetch was only unlucky", async () => {
    mockStatus.mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockRejectedValue(refusal(503));
    expect((await collectFalOp({ slug: SLUG, requestId: "req_1" })).status).toBe("pending");
  });
});

describe("collecting later", () => {
  it("reports a finished clip", async () => {
    mockStatus.mockResolvedValue({ status: "COMPLETED" });
    mockResult.mockResolvedValue({ data: { video: { url: "https://fal.media/c.mp4" } } });
    expect(await collectFalOp({ slug: SLUG, requestId: "req_1" }))
      .toEqual({ status: "completed", data: { video: { url: "https://fal.media/c.mp4" } } });
  });

  it("reports one still going", async () => {
    mockStatus.mockResolvedValue({ status: "IN_PROGRESS" });
    expect((await collectFalOp({ slug: SLUG, requestId: "req_1" })).status).toBe("pending");
  });

  // ⚠️ PENDING, not failed: a sweep that cannot reach Fal must leave the job alone rather than
  // refunding a clip we have already been billed for.
  it("treats an unreachable Fal as pending", async () => {
    mockStatus.mockRejectedValue(new Error("EAI_AGAIN"));
    expect((await collectFalOp({ slug: SLUG, requestId: "req_1" })).status).toBe("pending");
  });

  // A 404 is different in kind: Fal has no such render, so waiting forever is the wrong answer.
  it("treats a 404 as failed, since there is nothing to wait for", async () => {
    const err = new Error("not found"); err.status = 404;
    mockStatus.mockRejectedValue(err);
    expect((await collectFalOp({ slug: SLUG, requestId: "req_1" })).status).toBe("failed");
  });
});
