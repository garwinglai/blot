import { describe, it, expect } from "vitest";
import { applyFilters } from "../AssetPickerModal";

const A = (overrides) => ({
  id: "a",
  file_name: "neutral.jpg",
  asset_category: "product",
  resolution_score: 80,
  created_at: "2026-05-01T00:00:00Z",
  ...overrides,
});

describe("applyFilters", () => {
  const fixtures = [
    A({ id: "1", file_name: "serum.jpg", asset_category: "product", resolution_score: 90, created_at: "2026-05-20" }),
    A({ id: "2", file_name: "lifestyle-shot.png", asset_category: "lifestyle", resolution_score: 60, created_at: "2026-05-22" }),
    A({ id: "3", file_name: "logo.svg", asset_category: "logo", resolution_score: 100, created_at: "2026-05-15" }),
    A({ id: "4", file_name: "random.gif", asset_category: null, resolution_score: 40, created_at: "2026-05-21" }),
  ];

  it("returns everything for category='all'", () => {
    const out = applyFilters(fixtures, { query: "", category: "all", sortBy: "recent" });
    expect(out).toHaveLength(4);
  });

  it("filters by category", () => {
    const out = applyFilters(fixtures, { query: "", category: "product", sortBy: "recent" });
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe("1");
  });

  it("category='other' returns uncategorized + non-matching", () => {
    const out = applyFilters(fixtures, { query: "", category: "other", sortBy: "recent" });
    // Only the gif with null category counts as 'other'.
    expect(out.map((a) => a.id)).toEqual(["4"]);
  });

  it("filters by query (case-insensitive substring)", () => {
    const out = applyFilters(fixtures, { query: "STYLE", category: "all", sortBy: "recent" });
    expect(out.map((a) => a.id)).toEqual(["2"]);
  });

  it("query combines with category", () => {
    const out = applyFilters(fixtures, { query: "serum", category: "logo", sortBy: "recent" });
    expect(out).toHaveLength(0);
  });

  it("sorts by recent (newest created_at first) by default", () => {
    const out = applyFilters(fixtures, { query: "", category: "all", sortBy: "recent" });
    expect(out.map((a) => a.id)).toEqual(["2", "4", "1", "3"]); // 22, 21, 20, 15
  });

  it("sorts by resolution (highest first)", () => {
    const out = applyFilters(fixtures, { query: "", category: "all", sortBy: "resolution" });
    expect(out.map((a) => a.id)).toEqual(["3", "1", "2", "4"]);
  });

  it("treats missing created_at as epoch (sinks to bottom in recent sort)", () => {
    const withMissing = [...fixtures, A({ id: "5", file_name: "ancient.png", asset_category: "product", created_at: null })];
    const out = applyFilters(withMissing, { query: "", category: "all", sortBy: "recent" });
    expect(out[out.length - 1].id).toBe("5");
  });

  it("treats missing resolution_score as 0 in resolution sort", () => {
    const withMissing = [...fixtures, A({ id: "5", file_name: "ancient.png", resolution_score: undefined })];
    const out = applyFilters(withMissing, { query: "", category: "all", sortBy: "resolution" });
    expect(out[out.length - 1].id).toBe("5");
  });
});
