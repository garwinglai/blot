import { describe, it, expect } from "vitest";
import { MAX_KEYWORDS, normalizeKeyword, keywordKey, addKeyword, cleanKeywords } from "../researchKeywords";

describe("normalizeKeyword", () => {
  it("collapses whitespace and trims", () => {
    expect(normalizeKeyword("  merino   wool  socks ")).toBe("merino wool socks");
  });

  /** The comma is the separator in the field, so a phrase cannot keep one. */
  it("turns commas into spaces rather than searching them", () => {
    expect(normalizeKeyword("merino, wool")).toBe("merino wool");
  });

  it("is empty for nothing, so a stray Enter cannot make a blank pill", () => {
    expect(normalizeKeyword("   ")).toBe("");
    expect(normalizeKeyword(null)).toBe("");
  });

  it("caps the length, because this becomes a provider query", () => {
    expect(normalizeKeyword("x".repeat(200))).toHaveLength(60);
  });
});

/**
 * ⚠️ THE AD LIBRARY IGNORES WORD ORDER (`search_type=keyword_unordered`), so two
 * orderings are literally one query. Letting both in spends twice for one result
 * set — the same trap the retry prompt fell into with three rewordings of
 * "Atlanta party backdrop rental".
 */
describe("keywordKey", () => {
  it("treats a reordering as the same search", () => {
    expect(keywordKey("merino wool socks")).toBe(keywordKey("socks wool merino"));
  });

  it("still separates genuinely different phrases", () => {
    expect(keywordKey("wool socks")).not.toBe(keywordKey("wool base layer"));
  });
});

describe("addKeyword", () => {
  it("adds a cleaned phrase", () => {
    expect(addKeyword([], "  Cooling  Mat ")).toEqual(["Cooling Mat"]);
  });

  it("keeps the owner's own spelling, not a lowercased one", () => {
    expect(addKeyword([], "Merino Wool")).toEqual(["Merino Wool"]);
  });

  it("refuses a duplicate however it was ordered or cased", () => {
    const list = ["merino wool socks"];
    expect(addKeyword(list, "Socks Merino Wool")).toBe(list);
  });

  it("refuses an empty phrase", () => {
    expect(addKeyword([], "  ")).toEqual([]);
  });

  /** Each keyword is one paid Ad Library call, so the cap is a spend limit. */
  it("stops at the cap", () => {
    const full = ["a", "b", "c", "d", "e"];
    expect(full).toHaveLength(MAX_KEYWORDS);
    expect(addKeyword(full, "f")).toBe(full);
  });

  it("survives a non-array, so a malformed body cannot throw", () => {
    expect(addKeyword(null, "wool")).toEqual(["wool"]);
  });
});

/**
 * ⚠️ THE ROUTE APPLIES THE SAME RULES AS THE FIELD. A POST body is a POST body:
 * without this, twenty phrases is twenty paid searches.
 */
describe("cleanKeywords", () => {
  it("cleans, de-duplicates and caps whatever arrives", () => {
    const out = cleanKeywords([
      " wool socks ", "socks wool", "", null, "base layer",
      "merino tee", "wool hat", "wool gloves", "wool scarf",
    ]);
    expect(out).toEqual(["wool socks", "base layer", "merino tee", "wool hat", "wool gloves"]);
  });

  it("is empty for anything that is not a list", () => {
    expect(cleanKeywords("wool")).toEqual([]);
    expect(cleanKeywords(undefined)).toEqual([]);
  });
});
