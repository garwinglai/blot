import { describe, it, expect, beforeEach, vi } from "vitest";
import { check } from "../pageSpeed";
import { _resetCacheForTests } from "../diagnosticCache";

describe("pageSpeed — D3 (master §17)", () => {
  beforeEach(() => {
    _resetCacheForTests();
    delete process.env.PSI_API_KEY;
  });

  it("skips on missing url", async () => {
    expect(await check(null)).toEqual({ status: "skipped", reason: "no_url" });
  });

  it("skips when PSI_API_KEY is unset", async () => {
    expect(await check("https://x")).toEqual({ status: "skipped", reason: "missing_api_key" });
  });

  it("returns metrics on 200 PSI response", async () => {
    process.env.PSI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        lighthouseResult: {
          audits: {
            "largest-contentful-paint": { numericValue: 2500 },
            "speed-index": { numericValue: 1800 },
            "server-response-time": { numericValue: 400 },
          },
          categories: { performance: { score: 0.85 } },
        },
      }),
    }));
    const r = await check("https://x");
    expect(r.status).toBe("ok");
    expect(r.lcp_ms).toBe(2500);
    expect(r.speed_index_ms).toBe(1800);
    expect(r.ttfb_ms).toBe(400);
    expect(r.performance_score).toBe(0.85);
  });

  it("returns psi_error on non-200", async () => {
    process.env.PSI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => ({ ok: false, status: 500 }));
    const r = await check("https://x");
    expect(r.status).toBe("psi_error");
    expect(r.http).toBe(500);
  });
});
