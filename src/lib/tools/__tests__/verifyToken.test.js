import { describe, it, expect } from "vitest";
import {
  mintVerifyToken,
  hashVerifyToken,
  looksLikeVerifyToken,
  verifyTokenMatches,
  isExpired,
  VERIFY_TTL_MS,
} from "../verifyToken";

describe("verifyToken", () => {
  it("mints URL-safe tokens with no two alike", () => {
    const a = mintVerifyToken();
    const b = mintVerifyToken();
    expect(a).not.toBe(b);
    // It rides in a path segment, so a "/" or a "+" would break the link.
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(a.length).toBeGreaterThanOrEqual(43);
  });

  it("hashes to something that is not the token", () => {
    // The whole point: a database read must not yield a usable credential.
    const token = mintVerifyToken();
    const hash = hashVerifyToken(token);
    expect(hash).not.toBe(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes deterministically, so the lookup can be an index hit", () => {
    const token = mintVerifyToken();
    expect(hashVerifyToken(token)).toBe(hashVerifyToken(token));
  });

  it("matches a token against its own hash and nothing else", () => {
    const token = mintVerifyToken();
    expect(verifyTokenMatches(token, hashVerifyToken(token))).toBe(true);
    expect(verifyTokenMatches(mintVerifyToken(), hashVerifyToken(token))).toBe(false);
  });

  it("refuses junk without throwing", () => {
    // These arrive from a public URL, so every one of them is a real request shape.
    for (const junk of [null, undefined, "", "short", "has/slash", 42, {}]) {
      expect(looksLikeVerifyToken(junk)).toBe(false);
      expect(verifyTokenMatches(junk, hashVerifyToken("x"))).toBe(false);
    }
  });

  it("treats a hash of the wrong length as a miss rather than crashing", () => {
    // timingSafeEqual THROWS on mismatched lengths, which would turn a truncated
    // column into a 500 on a public route.
    expect(verifyTokenMatches(mintVerifyToken(), "abc")).toBe(false);
  });

  it("expires a link after its window and not before", () => {
    const now = Date.now();
    expect(isExpired(new Date(now + 1000).toISOString(), now)).toBe(false);
    expect(isExpired(new Date(now - 1000).toISOString(), now)).toBe(true);
    // A row written now must still be live at the end of the documented window.
    expect(isExpired(new Date(now + VERIFY_TTL_MS).toISOString(), now + VERIFY_TTL_MS - 1)).toBe(false);
  });

  it("treats a missing expiry as not expired", () => {
    // Null must never lock somebody out of a run they paid for with an address.
    expect(isExpired(null)).toBe(false);
  });
});
