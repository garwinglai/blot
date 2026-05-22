import { describe, it, expect, vi } from "vitest";
import { checkFundingSource } from "../checkFundingSource";

const INTEGRATION = {
  ad_account_id: "act_123",
  access_token: "tok_abc",
};

function makeFetch({ ok = true, status = 200, body = {} } = {}) {
  return vi.fn(async () => ({
    ok,
    status,
    json: async () => body,
  }));
}

describe("checkFundingSource", () => {
  it("returns hard fail when integration missing access_token", async () => {
    const r = await checkFundingSource({
      integration: { ad_account_id: "act_1" },
      fetchFn: vi.fn(),
    });
    expect(r.ok).toBe(false);
    expect(r.cta.href).toMatch(/business.facebook.com/);
  });

  it("returns hard fail on network error", async () => {
    const fetchFn = vi.fn(async () => { throw new Error("network down"); });
    const r = await checkFundingSource({ integration: INTEGRATION, fetchFn });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/network down/);
  });

  it("returns hard fail when Meta returns non-2xx", async () => {
    const fetchFn = makeFetch({ ok: false, status: 400, body: { error: { message: "bad request" } } });
    const r = await checkFundingSource({ integration: INTEGRATION, fetchFn });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/400/);
    expect(r.detail).toMatch(/bad request/);
  });

  it("returns hard fail when account_status is not ACTIVE", async () => {
    const fetchFn = makeFetch({ body: { account_status: 2, funding_source_details: { id: "1" } } });
    const r = await checkFundingSource({ integration: INTEGRATION, fetchFn });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/disabled/i);
  });

  it("returns hard fail when no funding_source_details", async () => {
    const fetchFn = makeFetch({ body: { account_status: 1 } });
    const r = await checkFundingSource({ integration: INTEGRATION, fetchFn });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/no payment method/i);
  });

  it("returns ok when account is active + funding source present", async () => {
    const fetchFn = makeFetch({
      body: {
        account_status: 1,
        funding_source_details: { id: "fund_1", display_string: "Visa ending in 4242" },
      },
    });
    const r = await checkFundingSource({ integration: INTEGRATION, fetchFn });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/4242/);
  });

  it("hard-fails with timeout label when fetch is aborted", async () => {
    // Simulate the AbortController firing — global fetch rejects with
    // AbortError when controller.abort() runs.
    const fetchFn = vi.fn(async () => {
      const err = new Error("The operation was aborted");
      err.name = "AbortError";
      throw err;
    });
    const r = await checkFundingSource({
      integration: INTEGRATION,
      fetchFn,
      timeoutMs: 25,
    });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/timed out/i);
    expect(r.detail).toMatch(/25/);
  });

  it("hard-fails when success response body is unparseable JSON", async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => { throw new Error("Unexpected token <"); },
    }));
    const r = await checkFundingSource({ integration: INTEGRATION, fetchFn });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/parse.*billing/i);
  });

  it("passes AbortSignal to fetch", async () => {
    const fetchFn = vi.fn(async (_url, opts) => {
      expect(opts?.signal).toBeDefined();
      return {
        ok: true,
        status: 200,
        json: async () => ({
          account_status: 1,
          funding_source_details: { id: "f", display_string: "OK" },
        }),
      };
    });
    await checkFundingSource({ integration: INTEGRATION, fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
