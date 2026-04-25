import { describe, it, expect } from "vitest";
import { extractGrantedBusinessIds } from "../oauth";

describe("extractGrantedBusinessIds", () => {
  it("returns null when /debug_token response is missing or empty", () => {
    expect(extractGrantedBusinessIds(null)).toBeNull();
    expect(extractGrantedBusinessIds({})).toBeNull();
    expect(extractGrantedBusinessIds({ data: {} })).toBeNull();
    expect(extractGrantedBusinessIds({ data: { granular_scopes: [] } })).toBeNull();
  });

  it("returns null when business_management scope isn't in granular_scopes", () => {
    const resp = {
      data: {
        granular_scopes: [
          { scope: "ads_management" },
          { scope: "pages_show_list", target_ids: ["page_1"] },
        ],
      },
    };
    expect(extractGrantedBusinessIds(resp)).toBeNull();
  });

  it("returns null when business_management has no target_ids (blanket grant)", () => {
    const resp = {
      data: {
        granular_scopes: [{ scope: "business_management" }],
      },
    };
    expect(extractGrantedBusinessIds(resp)).toBeNull();
  });

  it("returns null when business_management target_ids is empty", () => {
    const resp = {
      data: {
        granular_scopes: [{ scope: "business_management", target_ids: [] }],
      },
    };
    expect(extractGrantedBusinessIds(resp)).toBeNull();
  });

  it("returns the set of granted business IDs as strings", () => {
    const resp = {
      data: {
        granular_scopes: [
          { scope: "ads_management" },
          { scope: "ads_read" },
          { scope: "business_management", target_ids: ["1450764776046552"] },
        ],
      },
    };
    const out = extractGrantedBusinessIds(resp);
    expect(out).toBeInstanceOf(Set);
    expect(out.size).toBe(1);
    expect(out.has("1450764776046552")).toBe(true);
  });

  it("coerces numeric target_ids to strings for consistent comparison", () => {
    const resp = {
      data: {
        granular_scopes: [
          { scope: "business_management", target_ids: [123, "456"] },
        ],
      },
    };
    const out = extractGrantedBusinessIds(resp);
    expect(out.has("123")).toBe(true);
    expect(out.has("456")).toBe(true);
  });

  it("mirrors the real Meta response for Gar's 1-of-4 test case", () => {
    // Actual terminal log from the failing OAuth attempt
    const resp = {
      data: {
        granular_scopes: [
          { scope: "pages_show_list", target_ids: ["page_1"] },
          { scope: "ads_management" },
          { scope: "ads_read" },
          { scope: "business_management", target_ids: ["1450764776046552"] },
          { scope: "pages_read_engagement", target_ids: ["page_1"] },
        ],
      },
    };
    const out = extractGrantedBusinessIds(resp);
    expect(Array.from(out)).toEqual(["1450764776046552"]);
  });
});
