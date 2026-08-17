/**
 * City disambiguation — picking the right one of several same-named cities.
 *
 * ⚠️ THIS FILE EXISTS BECAUSE A PLAUSIBLE HEURISTIC WAS SIMPLY FALSE. Meta returns
 * full state names ("Georgia") while the rest of the app holds postal codes
 * ("GA"), and the obvious bridge — does the name start with the code — reads as
 * correct and is not: Georgia starts "ge", Texas "te", New York "ne", Kansas "ka".
 * It passes for California, Indiana and Ohio by coincidence, which is exactly why
 * it survived review. Live it meant every Atlanta lookup came back unresolved, so
 * a city Blot had inferred correctly would have been rejected as unrecognisable.
 *
 * The rows below are real shapes from Meta's adgeolocation search.
 */

import { describe, it, expect } from "vitest";
import { pickCity } from "../resolveCityKeys";

const ATLANTAS = [
  { key: "2430536", name: "Atlanta", region: "Georgia", region_id: 3853, country_code: "US" },
  { key: "2480308", name: "Atlanta", region: "Nebraska", region_id: 3870, country_code: "US" },
  { key: "2466953", name: "Atlanta", region: "Michigan", region_id: 3865, country_code: "US" },
  { key: "2525483", name: "Atlanta", region: "Texas", region_id: 3886, country_code: "US" },
];

describe("pickCity", () => {
  it("maps a postal code to the full state name", () => {
    expect(pickCity(ATLANTAS, { name: "Atlanta", region: "GA", country: "US" }).key).toBe("2430536");
  });

  // The states whose names genuinely do not begin with their code. Each one was
  // broken by the prefix heuristic; each one is a state a real customer lives in.
  it.each([
    ["GA", "Georgia", "2430536"],
    ["TX", "Texas", "2525483"],
    ["NE", "Nebraska", "2480308"],
    ["MI", "Michigan", "2466953"],
  ])("resolves %s to %s", (code, _name, key) => {
    expect(pickCity(ATLANTAS, { name: "Atlanta", region: code, country: "US" }).key).toBe(key);
  });

  it("accepts the full state name too, since callers hold both", () => {
    expect(pickCity(ATLANTAS, { name: "Atlanta", region: "Georgia", country: "US" }).key).toBe("2430536");
  });

  it("accepts Meta's own numeric region id", () => {
    expect(pickCity(ATLANTAS, { name: "Atlanta", region: "3886", country: "US" }).key).toBe("2525483");
  });

  // ⚠️ REFUSING IS THE FEATURE. An unmatched region becomes a review blocker the
  // owner can fix; a confident guess spends the budget in the wrong state.
  it("returns null rather than guessing when the region matches nothing", () => {
    expect(pickCity(ATLANTAS, { name: "Atlanta", region: "WA", country: "US" })).toBeNull();
  });

  it("takes the first match when no region was given", () => {
    expect(pickCity(ATLANTAS, { name: "Atlanta", region: "", country: "US" }).key).toBe("2430536");
  });

  it("ignores rows from another country", () => {
    const rows = [{ key: "9", name: "Atlanta", region: "Ontario", country_code: "CA" }];
    expect(pickCity(rows, { name: "Atlanta", region: "GA", country: "US" })).toBeNull();
  });

  it("prefers an exact name match over a partial one", () => {
    const rows = [
      { key: "1", name: "Atlantic City", region: "New Jersey", country_code: "US" },
      { key: "2", name: "Atlanta", region: "Georgia", country_code: "US" },
    ];
    expect(pickCity(rows, { name: "Atlanta", region: "GA", country: "US" }).key).toBe("2");
  });
});
