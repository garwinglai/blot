/**
 * The cities intent — the shape that has to survive a round trip.
 *
 * It is written by two different authors (the Region picker when an owner picks,
 * and Blot when it infers a city from the business profile), stored in one slot
 * (business_profiles.campaign_defaults.geo.intent), and read back on every later
 * campaign. If the shape drifts between those, a saved city silently stops being
 * re-pulled and the business gets asked where it operates all over again.
 */

import { describe, it, expect } from "vitest";
import { buildIntent, intentToMode } from "../regionConstants";

describe("cities intent", () => {
  it("carries name, region and key so push can resolve it later", () => {
    const intent = buildIntent({
      mode: "cities",
      selectedCities: [{ name: "Atlanta", region: "Georgia", country: "US", key: "2420379" }],
    });
    expect(intent.type).toBe("cities");
    expect(intent.cities[0]).toEqual({
      name: "Atlanta", region: "Georgia", country: "US", key: "2420379",
    });
  });

  it("accepts a city typed without a key — Meta may not be connected yet", () => {
    const intent = buildIntent({ mode: "cities", selectedCities: [{ name: "Atlanta" }] });
    expect(intent.cities[0]).toEqual({ name: "Atlanta", region: "", country: "US" });
    expect(intent.cities[0].key).toBeUndefined();
  });

  it("is incomplete with no cities, so the picker cannot save an empty region", () => {
    expect(buildIntent({ mode: "cities", selectedCities: [] })).toBeNull();
  });

  it("labels one to three cities by name and summarises beyond that", () => {
    const two = buildIntent({ mode: "cities", selectedCities: [{ name: "Atlanta" }, { name: "Savannah" }] });
    expect(two.label).toBe("Atlanta, Savannah");
    const four = buildIntent({
      mode: "cities",
      selectedCities: ["Atlanta", "Savannah", "Macon", "Augusta"].map((name) => ({ name })),
    });
    expect(four.label).toBe("4 cities");
  });

  // The picker reopens on the mode its saved intent names; a mismatch here means
  // a saved city default silently reopens as "Nationwide".
  it("reopens the picker on the cities option", () => {
    const intent = buildIntent({ mode: "cities", selectedCities: [{ name: "Atlanta" }] });
    expect(intentToMode(intent)).toBe("cities");
  });

  it("leaves the other modes alone", () => {
    expect(buildIntent({ mode: "states", selectedStates: ["GA"] }).type).toBe("states");
    expect(buildIntent({ mode: "nationwide" }).type).toBe("nationwide");
  });
});
