import { describe, it, expect } from "vitest";
import { deriveGeoNameToken, deriveGeoSummary } from "../geoSummary";
import { geoLabel } from "../../naming";

// The live plan, 2026-08-13: a florist at 675 Ponce De Leon Ave NE, Atlanta,
// targeting 15 miles. The brief said "Within 15 mi of your business". The ad set
// was named "Prospecting — US".
const ATLANTA_LOCAL = {
  countries: [],
  regions: [],
  custom_locations: [{ radius: 15, latitude: 33.7726, longitude: -84.3654, distance_unit: "mile" }],
  local_address: { line1: "675 Ponce De Leon Ave NE", city: "Atlanta", region: "GA", country: "US" },
};

describe("deriveGeoNameToken", () => {
  it("names the city and radius for a local business, never the country", () => {
    expect(deriveGeoNameToken(ATLANTA_LOCAL)).toBe("Atlanta 15mi");
  });

  it("agrees with the brief's own label about what is being targeted", () => {
    expect(deriveGeoSummary(ATLANTA_LOCAL)).toBe("Within 15 mi of your business");
    expect(deriveGeoNameToken(ATLANTA_LOCAL)).not.toBe("US");
  });

  it("falls back to the radius when no address city is stored", () => {
    expect(deriveGeoNameToken({ custom_locations: [{ radius: 25, distance_unit: "mile" }] }))
      .toBe("25mi radius");
  });

  it("uses km when that is the unit", () => {
    expect(deriveGeoNameToken({
      custom_locations: [{ radius: 10, distance_unit: "kilometer" }],
      local_address: { city: "Toronto" },
    })).toBe("Toronto 10km");
  });

  it("counts multiple storefronts rather than naming one", () => {
    expect(deriveGeoNameToken({ custom_locations: [{ radius: 10 }, { radius: 10 }, { radius: 5 }] }))
      .toBe("3 locations");
  });

  it("shows the state, not the Meta key", () => {
    expect(deriveGeoNameToken({ regions: [{ key: "US:GA" }] })).toBe("GA");
    expect(deriveGeoNameToken({ regions: [{ name: "California" }, { name: "Texas" }] }))
      .toBe("California, Texas");
    expect(deriveGeoNameToken({ regions: [{ name: "A" }, { name: "B" }, { name: "C" }] }))
      .toBe("3 states");
  });

  it("keeps country-code naming unchanged, so existing names stay stable", () => {
    expect(deriveGeoNameToken({ countries: ["US"] })).toBe("US");
    expect(deriveGeoNameToken({ countries: ["US", "CA"] })).toBe("US, CA");
    expect(deriveGeoNameToken({ countries: ["US", "CA", "GB", "AU"] })).toBe("4 countries");
  });

  it("says nothing when there is nothing to say", () => {
    expect(deriveGeoNameToken(null)).toBeNull();
    expect(deriveGeoNameToken({})).toBeNull();
  });
});

describe("geoLabel (ad set display name)", () => {
  it("reads the local radius off the ad set targeting", () => {
    expect(geoLabel({ targeting: ATLANTA_LOCAL })).toBe("Atlanta 15mi");
  });

  it("reads local_address when it sits beside geo_locations rather than inside", () => {
    expect(geoLabel({
      targeting: {
        geo_locations: { custom_locations: ATLANTA_LOCAL.custom_locations },
        local_address: ATLANTA_LOCAL.local_address,
      },
    })).toBe("Atlanta 15mi");
  });

  it("still names the country for a national campaign", () => {
    expect(geoLabel({ targeting: { countries: ["US"] } })).toBe("US");
    expect(geoLabel({ targeting: { geo_locations: { countries: ["CA"] } } })).toBe("CA");
  });

  it("falls back to the plan geo, then to US", () => {
    expect(geoLabel({}, { geo: { countries: ["GB"] } })).toBe("GB");
    expect(geoLabel({}, {})).toBe("US");
  });
});
