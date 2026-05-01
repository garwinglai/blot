import { describe, it, expect, beforeEach, vi } from "vitest";
import { check } from "../urlAvailability";
import { _resetCacheForTests } from "../diagnosticCache";

function mockFetchOnce(impl) {
  global.fetch = vi.fn(impl);
}

describe("urlAvailability — D2 (master §17)", () => {
  beforeEach(() => _resetCacheForTests());

  it("skips on missing url", async () => {
    expect(await check(null)).toEqual({ status: "skipped", reason: "no_url" });
  });

  it("returns ok on 2xx", async () => {
    mockFetchOnce(async () => ({ ok: true, status: 200, url: "https://x", redirected: false }));
    const r = await check("https://x");
    expect(r.status).toBe("ok");
    expect(r.http).toBe(200);
  });

  it("returns client_error on 404", async () => {
    mockFetchOnce(async () => ({ ok: false, status: 404, url: "https://x", redirected: false }));
    const r = await check("https://x/dead");
    expect(r.status).toBe("client_error");
    expect(r.http).toBe(404);
  });

  it("returns server_error on 503", async () => {
    mockFetchOnce(async () => ({ ok: false, status: 503, url: "https://x", redirected: false }));
    const r = await check("https://x/503");
    expect(r.status).toBe("server_error");
  });

  it("returns unreachable on network error", async () => {
    mockFetchOnce(async () => { throw new Error("ECONNREFUSED"); });
    const r = await check("https://nope");
    expect(r.status).toBe("unreachable");
    expect(r.reason).toBe("ECONNREFUSED");
  });

  it("retries with GET on 405", async () => {
    let calls = 0;
    global.fetch = vi.fn(async (_url, opts) => {
      calls++;
      if (opts.method === "HEAD") return { ok: false, status: 405, url: "https://x", redirected: false };
      return { ok: true, status: 200, url: "https://x", redirected: false };
    });
    const r = await check("https://x/405-then-200");
    expect(calls).toBe(2);
    expect(r.status).toBe("ok");
  });

  it("caches by URL — second call does not refetch", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, url: "https://cached", redirected: false }));
    global.fetch = fetchMock;
    await check("https://cached");
    await check("https://cached");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
