import { describe, it, expect } from "vitest";
import {
  LEAD_COOKIE,
  clientIp,
  hashIp,
  mintLeadToken,
  readLeadToken,
} from "../leadToken";

const req = (cookieValue, headers = {}) => ({
  cookies: { get: (name) => (name === LEAD_COOKIE && cookieValue ? { value: cookieValue } : undefined) },
  headers: { get: (name) => headers[name] ?? null },
});

describe("mintLeadToken", () => {
  it("is long enough to be a secret, not an identifier", () => {
    // 32 bytes of base64url. Anything materially shorter is guessable, and
    // guessing one reads a stranger's email address and paid-for audit.
    expect(mintLeadToken().length).toBeGreaterThanOrEqual(42);
  });

  it("does not repeat", () => {
    const seen = new Set(Array.from({ length: 200 }, () => mintLeadToken()));
    expect(seen.size).toBe(200);
  });

  it("is URL-safe, so it can never break a header or a cookie", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(mintLeadToken()).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });
});

describe("readLeadToken", () => {
  it("reads the cookie", () => {
    const token = mintLeadToken();
    expect(readLeadToken(req(token))).toBe(token);
  });

  it("is null with no cookie", () => {
    expect(readLeadToken(req(null))).toBeNull();
  });

  /**
   * A short value is not a token we minted, so it is a guess, a truncation, or
   * something hand-written. Treating it as absent sends the visitor to a fresh
   * session instead of a failed lookup they cannot act on.
   */
  it("rejects a value too short to be one of ours", () => {
    expect(readLeadToken(req("abc"))).toBeNull();
  });
});

describe("hashIp", () => {
  it("is stable, so the same origin lands in the same bucket", () => {
    expect(hashIp("203.0.113.7")).toBe(hashIp("203.0.113.7"));
  });

  it("separates different addresses", () => {
    expect(hashIp("203.0.113.7")).not.toBe(hashIp("203.0.113.8"));
  });

  it("never contains the address it was given", () => {
    expect(hashIp("203.0.113.7")).not.toContain("203");
  });

  it("buckets an unknown address rather than throwing", () => {
    // A request we cannot attribute must still be countable — and counted
    // together, so it is limited more than an identified one, not less.
    expect(hashIp(null)).toBe(hashIp(undefined));
    expect(hashIp(null)).toHaveLength(16);
  });
});

describe("clientIp", () => {
  /**
   * ⚠️ THE CLIENT IS THE FIRST ENTRY IN x-forwarded-for. Taking the last one
   * reads Vercel's own edge address for every visitor, which silently collapses
   * the per-IP limit into a single global bucket — the limit still "works", and
   * protects nothing.
   */
  it("takes the first hop, not the proxy", () => {
    expect(clientIp(req(null, { "x-forwarded-for": "198.51.100.9, 10.0.0.1, 10.0.0.2" })))
      .toBe("198.51.100.9");
  });

  it("falls back to x-real-ip", () => {
    expect(clientIp(req(null, { "x-real-ip": "198.51.100.9" }))).toBe("198.51.100.9");
  });

  it("is null when the platform tells us nothing", () => {
    expect(clientIp(req(null))).toBeNull();
  });
});
