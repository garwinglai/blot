import { describe, it, expect } from "vitest";
import { buildEstimateTargeting } from "../estimateTargeting";

/**
 * The spec Meta is asked to size. It must describe the audience the PUSH will
 * buy: an estimate of a looser audience reads as a promise nobody is paying for.
 */
describe("buildEstimateTargeting", () => {
  it("sends the country and the age range", () => {
    const { spec } = buildEstimateTargeting({
      targeting: { countries: ["US"], age_min: 25, age_max: 54, advantage_audience: true },
    });
    expect(spec.geo_locations).toEqual({ countries: ["US"] });
    expect(spec.age_min).toBe(25);
    expect(spec.age_max).toBe(54);
  });

  it("sends a radius as custom_locations, never as the country it sits in", () => {
    const { spec } = buildEstimateTargeting({
      targeting: { countries: [], custom_locations: [{ latitude: 33.7, longitude: -84.3, radius: 15, distance_unit: "mile" }] },
    });
    expect(spec.geo_locations.custom_locations).toHaveLength(1);
    expect(spec.geo_locations.countries).toBeUndefined();
  });

  /**
   * ⚠️ Interests bind delivery ONLY with Advantage+ off. Sending them while it is
   * on would size a narrower audience than the one being bought.
   */
  it("leaves interests out while Advantage+ is on, and sends them when it is off", () => {
    const interests = [{ id: "6003", name: "Shopify" }];
    const on = buildEstimateTargeting({ targeting: { countries: ["US"], interests, advantage_audience: true } });
    expect(on.spec.flexible_spec).toBeUndefined();
    expect(on.spec.targeting_automation).toEqual({ advantage_audience: 1 });

    const off = buildEstimateTargeting({ targeting: { countries: ["US"], interests, advantage_audience: false } });
    expect(off.spec.flexible_spec).toEqual([{ interests: [{ id: "6003", name: "Shopify" }] }]);
    expect(off.spec.targeting_automation).toBeUndefined();
  });

  it("carries custom audiences both ways, dropping the cold-prospecting sentinel", () => {
    const { spec } = buildEstimateTargeting({
      targeting: {
        countries: ["US"],
        custom_audiences: [{ id: "cold_prospecting" }, { id: "123" }],
        excluded_custom_audiences: [{ id: "456" }],
      },
    });
    expect(spec.custom_audiences).toEqual([{ id: "123" }]);
    expect(spec.excluded_custom_audiences).toEqual([{ id: "456" }]);
  });

  // No estimate beats a wrong one: each of these would otherwise size a
  // different audience than the push buys.
  it("asks for nothing when the location is unset", () => {
    expect(buildEstimateTargeting({ targeting: { geo_unresolved: true, countries: [] } }))
      .toEqual({ spec: null, missing: "location" });
  });

  it("asks for nothing when a state has no Meta key yet", () => {
    const out = buildEstimateTargeting({ targeting: { regions: ["CA"] } }, { regionKeys: new Map() });
    expect(out).toEqual({ spec: null, missing: "states" });
  });

  // ⚠️ THE RESOLVERS' REAL SHAPES. resolveUsStateRegionKeys returns
  // Map(code → { key, name }); resolveCityKeys returns Map(LOWERCASED name → …).
  // Get either wrong and the keys all miss, and the ad set sizes as the country.
  it("uses the resolved key once the lookup has one", () => {
    const { spec } = buildEstimateTargeting(
      { targeting: { regions: ["CA"] } },
      { regionKeys: new Map([["CA", { key: "3847", name: "California" }]]) },
    );
    expect(spec.geo_locations.regions).toEqual([{ key: "3847" }]);
  });

  it("finds a city by the lowercased name the resolver keyed it under", () => {
    const { spec } = buildEstimateTargeting(
      { targeting: { cities: [{ name: "San Diego", region: "California" }] } },
      { cityKeys: new Map([["san diego", { key: "2432207", name: "San Diego" }]]) },
    );
    expect(spec.geo_locations.cities).toEqual([{ key: "2432207" }]);
  });
});
