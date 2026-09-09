import { describe, it, expect } from "vitest";
import { expiresAtIso, isTokenExpired } from "../tokenExpiry";

/**
 * The bug these pin: Meta omits `expires_in` for non-expiring tokens, and the
 * Meta OAuth callback did `new Date().setSeconds(getSeconds() + undefined)` and
 * then `.toISOString()`. That throws a RangeError, which failed the whole
 * callback, so a *successful* Meta grant surfaced to the owner as
 * "meta_callback_failed: Invalid time value".
 */
describe("expiresAtIso", () => {
  it("returns an ISO timestamp that many seconds out", () => {
    const iso = expiresAtIso(5184000); // Meta's 60-day long-lived token
    const ms = new Date(iso).getTime() - Date.now();
    expect(ms).toBeGreaterThan(5183000 * 1000);
    expect(ms).toBeLessThanOrEqual(5184000 * 1000);
  });

  it("accepts a numeric string, since providers send JSON loosely", () => {
    expect(expiresAtIso("3600")).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  // ⚠️ THE ACTUAL REGRESSION. Every one of these used to produce an Invalid Date
  // and throw on toISOString() rather than returning a value.
  it.each([
    ["undefined (Meta's non-expiring token)", undefined],
    ["null", null],
    ["empty string", ""],
    ["garbage", "never"],
    ["zero", 0],
    ["negative", -1],
  ])("returns null for %s instead of throwing", (_label, input) => {
    expect(() => expiresAtIso(input)).not.toThrow();
    expect(expiresAtIso(input)).toBeNull();
  });
});

describe("isTokenExpired", () => {
  it("is true for a past timestamp", () => {
    expect(isTokenExpired(new Date(Date.now() - 1000).toISOString())).toBe(true);
  });

  it("is false for a future timestamp", () => {
    expect(isTokenExpired(new Date(Date.now() + 60_000).toISOString())).toBe(false);
  });

  /**
   * ⚠️ THE SECOND BUG, AND THE ONE THAT WOULD HAVE BITTEN THE MOMENT THE
   * CALLBACK STARTED WRITING NULL. `new Date(null)` is the epoch, so the naive
   * `new Date(row.token_expires_at) < new Date()` reports a never-expiring
   * token as expired since 1970 and tells the owner to reconnect a working
   * account. Null is the documented "never expires" value — see getValidToken's
   * isExpiring, which agrees.
   */
  it("treats null as never-expiring, not as expired in 1970", () => {
    expect(new Date(null) < new Date()).toBe(true); // the trap, for the record
    expect(isTokenExpired(null)).toBe(false);
    expect(isTokenExpired(undefined)).toBe(false);
    expect(isTokenExpired("")).toBe(false);
  });

  it("does not claim expiry from an unparseable timestamp", () => {
    expect(isTokenExpired("not a date")).toBe(false);
  });

  it("round-trips with expiresAtIso", () => {
    expect(isTokenExpired(expiresAtIso(3600))).toBe(false);
    expect(isTokenExpired(expiresAtIso(undefined))).toBe(false);
  });
});
