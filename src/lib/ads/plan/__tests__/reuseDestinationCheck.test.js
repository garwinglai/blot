/**
 * The reuse rule decides whether an owner gets told something about their page that Blot didn't
 * look at today. So these tests are mostly about the cases where reuse must NOT happen — the
 * savings case is one line and every guard around it is the point.
 */
import { describe, it, expect } from "vitest";
import { canReuseDestinationCheck, REUSE_MAX_AGE_MS } from "../reuseDestinationCheck";

const NOW = Date.parse("2026-08-08T12:00:00Z");
const ago = (ms) => new Date(NOW - ms).toISOString();
const HOUR = 60 * 60 * 1000;

const clean = (over = {}) => ({
  url: "https://shop.com/serum",
  status: "clean",
  checked_at: ago(2 * 24 * HOUR),
  content_hash: "abc123",
  findings: [],
  ...over,
});

const can = (prior, over = {}) =>
  canReuseDestinationCheck(prior, { url: "https://shop.com/serum", contentHash: "abc123", now: NOW, ...over });

describe("when a page can stand on its old read", () => {
  it("reuses a clean read of the same page whose words haven't changed", () => {
    expect(can(clean())).toBe(true);
  });

  // Same page, said two different ways. Re-reading over a trailing slash would spend a scrape to
  // learn nothing.
  it("treats a trailing slash and host casing as the same page", () => {
    expect(can(clean({ url: "https://SHOP.com/serum/" }))).toBe(true);
  });
});

describe("when it has to look again", () => {
  it("never reuses a read that found something, however recent", () => {
    // The owner may have acted on it. Repeating a fix they already made is the failure this
    // whole feature has to avoid, so 'issues' is not a cache entry at any age.
    const recent = clean({ status: "issues", checked_at: ago(HOUR), findings: [{ issue: "i", fix: "f" }] });
    expect(can(recent)).toBe(false);
  });

  it("never reuses a 'clean' record that somehow carries findings", () => {
    expect(can(clean({ findings: [{ issue: "i", fix: "f" }] }))).toBe(false);
  });

  it("looks again the moment a single word on the page changes", () => {
    expect(can(clean(), { contentHash: "def456" })).toBe(false);
  });

  it("looks again for a different page on the same site", () => {
    expect(can(clean({ url: "https://shop.com/cream" }))).toBe(false);
  });

  // ?variant= genuinely changes what is being sold, so it is a different page.
  it("looks again when the query string differs", () => {
    expect(can(clean(), { url: "https://shop.com/serum?variant=2" })).toBe(false);
  });

  it("stops reusing past the age ceiling", () => {
    expect(can(clean({ checked_at: ago(REUSE_MAX_AGE_MS - HOUR) }))).toBe(true);
    expect(can(clean({ checked_at: ago(REUSE_MAX_AGE_MS + HOUR) }))).toBe(false);
  });

  // Records written before hashing existed have nothing to compare, which is not the same as
  // matching. Without this they would all reuse on their first read.
  it("refuses a record with no stored hash", () => {
    expect(can(clean({ content_hash: null }))).toBe(false);
  });

  // A failed freshness probe hands back no hash. That is "we don't know", and not knowing means
  // reading the page rather than assuming it's the same.
  it("refuses when the probe couldn't read the page", () => {
    expect(can(clean(), { contentHash: null })).toBe(false);
  });

  it("refuses a record with an unusable or future date", () => {
    expect(can(clean({ checked_at: "not a date" }))).toBe(false);
    expect(can(clean({ checked_at: new Date(NOW + HOUR).toISOString() }))).toBe(false);
  });

  it("refuses when there is no prior record at all", () => {
    expect(can(null)).toBe(false);
  });
});
