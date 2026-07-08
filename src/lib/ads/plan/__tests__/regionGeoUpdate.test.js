import { describe, it, expect } from "vitest";
import { intentToPlanGeo, buildGeoUpdate, planToRegionIntent } from "../planEditTransforms";
import { formatGeoSummary, formatLocalAddressLabel } from "../helpers/geoSummary";

const BERKELEY = { lat: 37.87, lng: -122.27, city: "Berkeley", region: "CA", line1: "1259 Carrison St" };

describe("intentToPlanGeo", () => {
  it("local → custom_locations with clamped radius", () => {
    const geo = intentToPlanGeo({ type: "local", address: BERKELEY, radius: 25, unit: "mile" });
    expect(geo.countries).toEqual([]);
    expect(geo.custom_locations).toEqual([
      { latitude: 37.87, longitude: -122.27, radius: 25, distance_unit: "mile" },
    ]);
  });

  it("local without coordinates falls back to US", () => {
    expect(intentToPlanGeo({ type: "local", address: { line1: "x" }, radius: 10 }))
      .toEqual({ countries: ["US"], regions: [], custom_locations: [] });
  });

  it("states → bare region codes (resolved to Meta keys at push)", () => {
    expect(intentToPlanGeo({ type: "states", states: ["CA", "TX"] }))
      .toEqual({ countries: [], regions: ["CA", "TX"], custom_locations: [] });
  });

  it("nationwide and multi-country", () => {
    expect(intentToPlanGeo({ type: "nationwide", country: "US" }))
      .toEqual({ countries: ["US"], regions: [], custom_locations: [] });
    expect(intentToPlanGeo({ type: "countries", countries: ["US", "CA"] }))
      .toEqual({ countries: ["US", "CA"], regions: [], custom_locations: [] });
  });
});

describe("buildGeoUpdate", () => {
  const plan = { campaigns: [{ ad_sets: [{ name: "Cold", targeting: { countries: ["US"] } }] }] };

  it("fans flat + nested geo across ad sets; no label is stored", () => {
    const intent = { type: "local", address: BERKELEY, radius: 25, unit: "mile", label: "Within 25 mi of Berkeley, CA" };
    const update = buildGeoUpdate(plan, intent);
    const t = update.campaigns[0].ad_sets[0].targeting;
    expect(t.custom_locations).toHaveLength(1);
    expect(t.countries).toEqual([]);
    // both shapes written so push.js (flat) and display (nested) agree
    expect(t.geo_locations.custom_locations).toHaveLength(1);
    // The label is NOT stored — it's derived from the targeting at read time.
    expect(update.geo_summary).toBeUndefined();
    expect(formatGeoSummary(update)).toBe("Within 25 mi of your business");
  });

  it("derives the label from the applied targeting", () => {
    const update = buildGeoUpdate(plan, { type: "countries", countries: ["US", "CA"] });
    expect(update.geo_summary).toBeUndefined();
    expect(formatGeoSummary(update)).toBe("United States, Canada");
  });

  it("stores the local address on targeting, but not in the Meta geo shape", () => {
    const update = buildGeoUpdate(plan, { type: "local", address: BERKELEY, radius: 25, unit: "mile" });
    const t = update.campaigns[0].ad_sets[0].targeting;
    // Display-only sibling for the Region editor round-trip.
    expect(t.local_address).toEqual(BERKELEY);
    // Never leaks into the shape push.js forwards to Meta.
    expect(t.geo_locations.local_address).toBeUndefined();
    expect(t.geo_locations.custom_locations[0]).not.toHaveProperty("address");
  });

  it("clears the local address when switching away from a local radius", () => {
    const localPlan = buildGeoUpdate(plan, { type: "local", address: BERKELEY, radius: 25 });
    const national = buildGeoUpdate(localPlan, { type: "nationwide", country: "US" });
    expect(national.campaigns[0].ad_sets[0].targeting.local_address).toBeNull();
  });
});

describe("planToRegionIntent", () => {
  it("reads a local plan, prefilling address from the brand kit", () => {
    const plan = { ad_sets: [{ targeting: { custom_locations: [{ radius: 25, distance_unit: "mile" }] } }] };
    const intent = planToRegionIntent(plan, BERKELEY);
    expect(intent).toMatchObject({ type: "local", radius: 25, unit: "mile", address: BERKELEY });
  });

  it("prefers the address stored on the plan over the brand kit", () => {
    const EMERYVILLE = { lat: 37.83, lng: -122.29, city: "Emeryville", region: "CA", line1: "1535 Brunswig Ln" };
    const plan = buildGeoUpdate(
      { ad_sets: [{ targeting: {} }] },
      { type: "local", address: EMERYVILLE, radius: 25, unit: "mile" },
    );
    // Brand kit has a DIFFERENT address; the plan's own address wins so the
    // editor repopulates what the campaign actually targets.
    const intent = planToRegionIntent(plan, BERKELEY);
    expect(intent).toMatchObject({ type: "local", address: EMERYVILLE });
  });

  it("reads states and countries", () => {
    expect(planToRegionIntent({ ad_sets: [{ targeting: { regions: ["CA", "TX"] } }] }))
      .toMatchObject({ type: "states", states: ["CA", "TX"] });
    expect(planToRegionIntent({ ad_sets: [{ targeting: { countries: ["US", "CA"] } }] }))
      .toMatchObject({ type: "countries", countries: ["US", "CA"] });
  });

  it("defaults to nationwide US", () => {
    expect(planToRegionIntent({ ad_sets: [{ targeting: { countries: ["US"] } }] }))
      .toMatchObject({ type: "nationwide", country: "US" });
  });
});

describe("formatLocalAddressLabel", () => {
  const plan = { campaigns: [{ ad_sets: [{ targeting: {} }] }] };

  it("returns the stored street line for a local plan", () => {
    const update = buildGeoUpdate(plan, { type: "local", address: BERKELEY, radius: 25 });
    expect(formatLocalAddressLabel(update)).toBe("1259 Carrison St");
  });

  it("falls back to city/state when there's no street line", () => {
    const update = buildGeoUpdate(plan, {
      type: "local",
      address: { lat: 37.87, lng: -122.27, city: "Berkeley", region: "CA" },
      radius: 25,
    });
    expect(formatLocalAddressLabel(update)).toBe("Berkeley, CA");
  });

  it("is null for non-local plans", () => {
    expect(formatLocalAddressLabel(buildGeoUpdate(plan, { type: "nationwide", country: "US" }))).toBeNull();
  });
});
