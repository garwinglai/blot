import { describe, it, expect } from "vitest";
import { hasHostMatch } from "../websiteHasAccount";

/**
 * The half of websiteHasAccount that decides. The `ilike` in the query is only a
 * narrowing filter, so every case below is a row Postgres WOULD hand back and
 * this function has to sort out.
 */
describe("hasHostMatch", () => {
  const rows = (...urls) => urls.map((source_url) => ({ source_url }));

  it("matches the same host across www, scheme and trailing slash", () => {
    expect(hasHostMatch(rows("https://www.acme.com"), "acme.com")).toBe(true);
    expect(hasHostMatch(rows("https://acme.com"), "https://www.acme.com/")).toBe(true);
    expect(hasHostMatch(rows("https://acme.com/"), "acme.com")).toBe(true);
    expect(hasHostMatch(rows("https://acme.com"), "https://acme.com/pricing")).toBe(true);
  });

  it("ignores case on both sides", () => {
    expect(hasHostMatch(rows("https://ACME.com"), "acme.com")).toBe(true);
  });

  /**
   * ⚠️ THE REASON THE JS CHECK EXISTS. `ilike '%acme.com%'` returns every one of
   * these, and treating the SQL result as the answer would tell a stranger their
   * brand new domain already has an account.
   */
  it("rejects hosts the ilike filter would have returned", () => {
    expect(hasHostMatch(rows("https://notacme.com"), "acme.com")).toBe(false);
    expect(hasHostMatch(rows("https://acme.com.phishing.net"), "acme.com")).toBe(false);
  });

  /**
   * ⚠️ EXACT HOST, NEVER THE REGISTRABLE DOMAIN, AND THIS IS NOT AN OVERSIGHT.
   * Loosening this to "same root domain" reads like a fix and is a bug: every
   * store on `*.myshopify.com` would report every other one as an existing
   * account, and this table already holds a `streamone.carrd.co`. Shared hosting
   * domains make subdomain matching wrong for exactly the customers most likely
   * to be on them.
   */
  it("treats a subdomain as a different website", () => {
    expect(hasHostMatch(rows("https://shop.acme.com"), "acme.com")).toBe(false);
    expect(hasHostMatch(rows("https://one.myshopify.com"), "two.myshopify.com")).toBe(false);
  });

  /** A real row in this table has `source_url: ""`. Blank must never match blank. */
  it("never matches on an empty or missing source_url", () => {
    expect(hasHostMatch(rows(""), "")).toBe(false);
    expect(hasHostMatch(rows(""), "acme.com")).toBe(false);
    expect(hasHostMatch(rows(null, undefined), "acme.com")).toBe(false);
    expect(hasHostMatch([{}], "acme.com")).toBe(false);
  });

  it("is false for no rows at all", () => {
    expect(hasHostMatch([], "acme.com")).toBe(false);
    expect(hasHostMatch(null, "acme.com")).toBe(false);
  });

  it("finds a match anywhere in the batch", () => {
    expect(hasHostMatch(rows("https://a.com", "https://b.com", "https://www.acme.com"), "acme.com")).toBe(true);
  });
});
