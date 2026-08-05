import { describe, it, expect } from "vitest";
import { sortResearchAds } from "../sortResearchAds";

const ad = (id, start) => ({ id, ad_delivery_start_time: start });

const OLD = ad("old", "2025-01-01T00:00:00Z");
const MID = ad("mid", "2026-03-01T00:00:00Z");
const NEW = ad("new", "2026-07-01T00:00:00Z");

describe("sortResearchAds", () => {
  it("leaves relevance order untouched", () => {
    const input = [MID, NEW, OLD];
    expect(sortResearchAds(input, "relevance").map((a) => a.id)).toEqual(["mid", "new", "old"]);
  });

  it("orders newest first and longest-running first", () => {
    expect(sortResearchAds([MID, OLD, NEW], "newest").map((a) => a.id)).toEqual(["new", "mid", "old"]);
    expect(sortResearchAds([MID, NEW, OLD], "longest").map((a) => a.id)).toEqual(["old", "mid", "new"]);
  });

  it("parks undated ads at the end instead of letting them win either extreme", () => {
    const undated = ad("undated", null);
    expect(sortResearchAds([undated, NEW, OLD], "newest").map((a) => a.id))
      .toEqual(["new", "old", "undated"]);
    expect(sortResearchAds([undated, NEW, OLD], "longest").map((a) => a.id))
      .toEqual(["old", "new", "undated"]);
  });

  it("treats an unparseable date as undated rather than as epoch zero", () => {
    const junk = ad("junk", "not-a-date");
    expect(sortResearchAds([junk, NEW], "longest").map((a) => a.id)).toEqual(["new", "junk"]);
  });

  it("never mutates the input", () => {
    const input = [MID, NEW, OLD];
    sortResearchAds(input, "newest");
    expect(input.map((a) => a.id)).toEqual(["mid", "new", "old"]);
  });

  it("tolerates junk input", () => {
    expect(sortResearchAds(null, "newest")).toEqual([]);
    expect(sortResearchAds(undefined, "relevance")).toEqual([]);
  });
});
