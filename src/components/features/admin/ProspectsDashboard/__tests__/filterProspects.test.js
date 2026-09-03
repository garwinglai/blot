import { describe, it, expect } from "vitest";
import { filterProspects, isFiltered, EMPTY_FILTERS } from "../filterProspects";

const F = (o) => ({ ...EMPTY_FILTERS, ...o });
const row = (o) => ({
  page_name: "X", category: null, page_likes: 5000, instagram_handle: null,
  contacted: false, contacted_linkedin: false, contacted_instagram: false, contacted_tiktok: false, ...o,
});

describe("size bands", () => {
  const rows = [
    row({ page_name: "tiny", page_likes: 100 }),
    row({ page_name: "icp", page_likes: 5000 }),
    row({ page_name: "large", page_likes: 400000 }),
    row({ page_name: "giant", page_likes: 30000000 }),
    row({ page_name: "unknown", page_likes: null }),
  ];

  it("Right size isolates the avatar and excludes Amazon-scale pages", () => {
    expect(filterProspects(rows, F({ page_likes: "icp" })).map((r) => r.page_name)).toEqual(["icp"]);
  });

  it("Over 1M finds exactly the giants", () => {
    expect(filterProspects(rows, F({ page_likes: "giant" })).map((r) => r.page_name)).toEqual(["giant"]);
  });

  it("never claims an unknown size for a band", () => {
    // An absent page_likes is not "small" — asserting it into a band would put
    // 29 unmeasured businesses into whichever bucket the reader trusts most.
    for (const band of ["icp", "tiny", "large", "giant"]) {
      expect(filterProspects(rows, F({ page_likes: band })).some((r) => r.page_name === "unknown")).toBe(false);
    }
    expect(filterProspects(rows, F({ page_likes: "all" }))).toHaveLength(5);
  });
});

describe("instagram states", () => {
  const rows = [
    row({ page_name: "has", instagram_handle: "brand" }),
    row({ page_name: "none", instagram_handle: "" }),
    row({ page_name: "unchecked", instagram_handle: null }),
  ];

  it('separates "checked, none" from "not checked" — different next actions', () => {
    expect(filterProspects(rows, F({ instagram_handle: "has" })).map((r) => r.page_name)).toEqual(["has"]);
    expect(filterProspects(rows, F({ instagram_handle: "none" })).map((r) => r.page_name)).toEqual(["none"]);
    expect(filterProspects(rows, F({ instagram_handle: "unchecked" })).map((r) => r.page_name)).toEqual(["unchecked"]);
  });
});

describe("text and checkbox filters", () => {
  it("matches name or category, case-insensitively", () => {
    const rows = [row({ page_name: "Ultimate Roofing" }), row({ page_name: "Zed", category: "Pest Control" })];
    expect(filterProspects(rows, F({ page_name: "roof" }))).toHaveLength(1);
    expect(filterProspects(rows, F({ page_name: "pest" }))).toHaveLength(1);
  });

  it("filters each outreach channel independently", () => {
    const rows = [
      row({ page_name: "li", contacted: true, contacted_linkedin: true }),
      row({ page_name: "tt", contacted: true, contacted_tiktok: true }),
    ];
    expect(filterProspects(rows, F({ contacted_linkedin: "yes" })).map((r) => r.page_name)).toEqual(["li"]);
    expect(filterProspects(rows, F({ contacted_tiktok: "no" })).map((r) => r.page_name)).toEqual(["li"]);
  });

  it("combines filters with AND, so they narrow rather than widen", () => {
    const rows = [
      row({ page_name: "match", page_likes: 5000, contacted: false }),
      row({ page_name: "wrong size", page_likes: 9000000, contacted: false }),
      row({ page_name: "already done", page_likes: 5000, contacted: true }),
    ];
    const got = filterProspects(rows, F({ page_likes: "icp", contacted: "no" }));
    expect(got.map((r) => r.page_name)).toEqual(["match"]);
  });

  it("returns everything when nothing is set", () => {
    const rows = [row({}), row({})];
    expect(filterProspects(rows, EMPTY_FILTERS)).toHaveLength(2);
    expect(isFiltered(EMPTY_FILTERS)).toBe(false);
    expect(isFiltered(F({ page_likes: "icp" }))).toBe(true);
  });
});
