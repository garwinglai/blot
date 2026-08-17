/**
 * The rule this file exists to hold: an unknown location NEVER becomes a guess.
 *
 * Every assertion here is a place where "I don't know where this business
 * operates" used to quietly turn into `countries: ["US"]` — a local florist
 * buying impressions in fifty states, with nothing in the plan looking wrong.
 * There were four such defaults on the path from planner to Meta, so there are
 * four kinds of test.
 */

import { describe, it, expect } from "vitest";
import { normalizeGeo, buildProspectingTargeting } from "../buildTargeting";
import { deriveGeoSummary, deriveGeoNameToken, formatGeoSummary } from "../geoSummary";

const UNRESOLVED = { type: "unresolved", countries: [], regions: [], cities: [], custom_locations: [] };

describe("normalizeGeo", () => {
  it("returns null for an unresolved location rather than defaulting to the US", () => {
    expect(normalizeGeo(UNRESOLVED)).toBeNull();
  });

  it("still defaults legacy rows with no geo at all, which is a different case", () => {
    expect(normalizeGeo(null)).toEqual({ countries: ["US"], regions: [], custom_locations: [] });
  });

  it("maps resolved cities to Meta's shape", () => {
    const out = normalizeGeo({ type: "cities", cities: [{ key: "2420379", name: "Atlanta" }] });
    expect(out.cities[0].key).toBe("2420379");
    expect(out.countries).toEqual([]);
  });

  // ⚠️ THE REGRESSION THIS FILE NOW EXISTS FOR. Demanding a key here made every
  // Blot-planned city normalize to null, and translateAdSet then fell back to the
  // model's own targeting — so "across Atlanta" shipped as the whole state of
  // Georgia. Keys are resolved at push; a name is a complete answer at plan time.
  it("keeps a city that has only a name — keys are resolved at push", () => {
    const out = normalizeGeo({ type: "cities", cities: [{ name: "Atlanta", region: "GA" }] });
    expect(out).not.toBeNull();
    expect(out.cities[0]).toMatchObject({ name: "Atlanta", region: "GA", country: "US" });
    expect(out.regions).toEqual([]);
  });

  it("is null only when there is no city at all", () => {
    expect(normalizeGeo({ type: "cities", cities: [] })).toBeNull();
  });

  it("carries an explicit radius on a city when one is set", () => {
    const out = normalizeGeo({ type: "cities", cities: [{ key: "1", radius: 10 }] });
    expect(out.cities[0]).toEqual({ key: "1", radius: 10, distance_unit: "mile" });
  });
});

describe("buildProspectingTargeting", () => {
  it("throws rather than building targeting for an unresolved location", () => {
    expect(() => buildProspectingTargeting({ geo: UNRESOLVED, audiences: null }))
      .toThrow(/never resolved/i);
  });

  it("builds normally for a resolved location", () => {
    const t = buildProspectingTargeting({ geo: { type: "states", regions: ["GA"] }, audiences: null });
    expect(t.geo_locations.regions).toEqual(["GA"]);
  });
});

describe("geo labels", () => {
  it("says the location is not set instead of claiming nationwide", () => {
    expect(deriveGeoSummary({ geo_unresolved: true, countries: [], regions: [] }))
      .toBe("Location not set");
    expect(deriveGeoNameToken({ geo_unresolved: true, countries: [] }))
      .toBe("Location not set");
  });

  it("names cities in the summary", () => {
    expect(deriveGeoSummary({ cities: [{ name: "Atlanta" }, { name: "Savannah" }] }))
      .toBe("Atlanta, Savannah");
  });

  // ⚠️ THE ONE THAT MATTERS MOST. formatGeoSummary ends in `return "United
  // States"`, so a lost flag doesn't render as blank — it renders as a confident
  // lie on the brief the owner approves.
  it("does not let an unresolved plan render as United States", () => {
    const planData = { ad_sets: [{ targeting: { geo_unresolved: true, countries: [], regions: [], custom_locations: [] } }] };
    expect(formatGeoSummary(planData)).toBe("Location not set");
  });

  it("still reports United States for a genuine national plan", () => {
    const planData = { ad_sets: [{ targeting: { countries: ["US"], regions: [], custom_locations: [] } }] };
    expect(formatGeoSummary(planData)).toBe("United States");
  });
});
