import { describe, it, expect } from "vitest";
import { deriveGeoSummary, formatGeoSummary } from "../geoSummary";

describe("deriveGeoSummary", () => {
  it("labels a local radius target", () => {
    expect(
      deriveGeoSummary({ countries: [], regions: [], custom_locations: [{ radius: 25, distance_unit: "mile" }] }),
    ).toBe("Within 25 mi of your business");
  });

  it("labels a kilometer radius", () => {
    expect(
      deriveGeoSummary({ custom_locations: [{ radius: 10, distance_unit: "kilometer" }] }),
    ).toBe("Within 10 km of your business");
  });

  it("labels states (codes or objects), capping the list", () => {
    expect(deriveGeoSummary({ regions: ["CA", "TX"] })).toBe("CA, TX");
    expect(deriveGeoSummary({ regions: [{ name: "California" }, { name: "Texas" }] })).toBe("California, Texas");
    expect(deriveGeoSummary({ regions: ["CA", "TX", "NY", "FL"] })).toBe("4 states");
  });

  it("labels nationwide US and multi-country", () => {
    expect(deriveGeoSummary({ countries: ["US"] })).toBe("United States");
    expect(deriveGeoSummary({ countries: ["US", "CA"] })).toBe("United States, Canada");
    expect(deriveGeoSummary({ countries: ["US", "CA", "GB", "AU"] })).toBe("4 countries");
  });

  it("returns null when there's nothing to show", () => {
    expect(deriveGeoSummary({ countries: [], regions: [], custom_locations: [] })).toBeNull();
    expect(deriveGeoSummary(null)).toBeNull();
  });
});

describe("formatGeoSummary", () => {
  it("ignores any stored geo_summary and derives from the targeting", () => {
    // The label is never trusted from storage (it drifts/drops); targeting wins.
    const plan = {
      geo_summary: "Within 25 mi of Berkeley, CA",
      campaigns: [{ ad_sets: [{ targeting: { countries: ["CA"] } }] }],
    };
    expect(formatGeoSummary(plan)).toBe("Canada");
  });

  it("derives from flat ad-set targeting", () => {
    const plan = {
      campaigns: [{ ad_sets: [{ targeting: { custom_locations: [{ radius: 25, distance_unit: "mile" }] } }] }],
    };
    expect(formatGeoSummary(plan)).toBe("Within 25 mi of your business");
  });

  it("derives from nested geo_locations (manual brief edits)", () => {
    const plan = { ad_sets: [{ targeting: { geo_locations: { countries: ["CA"] } } }] };
    expect(formatGeoSummary(plan)).toBe("Canada");
  });

  it("defaults to United States when geo is empty", () => {
    expect(formatGeoSummary({ campaigns: [{ ad_sets: [{ targeting: {} }] }] })).toBe("United States");
    expect(formatGeoSummary(null)).toBe("United States");
  });
});
