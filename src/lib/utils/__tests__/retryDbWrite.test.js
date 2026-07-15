import { describe, it, expect, vi } from "vitest";
import { isTransientNetworkError, retryDbWrite } from "../retryDbWrite";

describe("isTransientNetworkError", () => {
  it("matches connection-level failures", () => {
    expect(isTransientNetworkError(new TypeError("fetch failed"))).toBe(true);
    expect(isTransientNetworkError("read ECONNRESET")).toBe(true);
    expect(isTransientNetworkError({ message: "connect ETIMEDOUT" })).toBe(true);
    expect(isTransientNetworkError({ message: "socket hang up" })).toBe(true);
  });

  it("does NOT match real DB / validation errors", () => {
    expect(isTransientNetworkError({ message: 'duplicate key value violates unique constraint' })).toBe(false);
    expect(isTransientNetworkError({ message: "new row violates row-level security policy" })).toBe(false);
    expect(isTransientNetworkError(null)).toBe(false);
  });
});

describe("retryDbWrite", () => {
  const opts = { attempts: 3, baseDelayMs: 0 };

  it("retries a transient { error } then succeeds", async () => {
    const run = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { message: "TypeError: fetch failed" } })
      .mockResolvedValueOnce({ data: { id: "p1" }, error: null });
    const res = await retryDbWrite(run, opts);
    expect(res).toEqual({ data: { id: "p1" }, error: null });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("returns a non-transient error immediately, no retry", async () => {
    const run = vi.fn().mockResolvedValue({ data: null, error: { message: "unique constraint" } });
    const res = await retryDbWrite(run, opts);
    expect(res.error.message).toBe("unique constraint");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("retries a thrown network error, rethrows if it never recovers", async () => {
    const run = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    await expect(retryDbWrite(run, opts)).rejects.toThrow(/fetch failed/);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("rethrows a non-network throw immediately", async () => {
    const run = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(retryDbWrite(run, opts)).rejects.toThrow("boom");
    expect(run).toHaveBeenCalledTimes(1);
  });
});
