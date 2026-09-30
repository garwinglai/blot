import { describe, it, expect } from "vitest";
import { expiresAtIso } from "../tokenExpiry";

/**
 * The bug these pin: a provider omits `expires_in` for non-expiring tokens, and
 * `new Date().setSeconds(getSeconds() + undefined)` then `.toISOString()` throws
 * a RangeError, which failed a whole OAuth callback, so a *successful* grant
 * surfaced to the owner as "Invalid time value".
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
