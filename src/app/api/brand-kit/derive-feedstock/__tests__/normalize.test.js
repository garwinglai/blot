import { describe, it, expect } from "vitest";
import { __test__ } from "../route";

const { _normalizeScraped } = __test__;

describe("_normalizeScraped", () => {
  it("returns empty array for non-array input", () => {
    expect(_normalizeScraped(null)).toEqual([]);
    expect(_normalizeScraped("string")).toEqual([]);
    expect(_normalizeScraped({})).toEqual([]);
  });

  it("passes through { url, markdown } shape unchanged", () => {
    const input = [
      { url: "https://x", markdown: "content x" },
      { url: "https://y", markdown: "content y" },
    ];
    const out = _normalizeScraped(input);
    expect(out).toEqual(input);
  });

  it("treats plain strings as markdown with null url", () => {
    const out = _normalizeScraped(["plain markdown one", "plain markdown two"]);
    expect(out).toEqual([
      { url: null, markdown: "plain markdown one" },
      { url: null, markdown: "plain markdown two" },
    ]);
  });

  it("accepts source_url / content / text aliases", () => {
    const input = [
      { source_url: "https://x", content: "via content" },
      { url: "https://y", text: "via text" },
    ];
    const out = _normalizeScraped(input);
    expect(out[0]).toEqual({ url: "https://x", markdown: "via content" });
    expect(out[1]).toEqual({ url: "https://y", markdown: "via text" });
  });

  it("drops entries without markdown", () => {
    const input = [
      { url: "https://x", markdown: "good" },
      { url: "https://y" },
      null,
      undefined,
    ];
    const out = _normalizeScraped(input);
    expect(out).toEqual([{ url: "https://x", markdown: "good" }]);
  });
});
