import { describe, it, expect } from "vitest";
import { enforceSpecialCategoryTargeting, withoutLookalikes, specialCategoryCountries } from "../specialCategoryTargeting";

/** Meta's rules for Housing, Employment and Financial Products and Services, at the door to Meta. */
describe("enforceSpecialCategoryTargeting", () => {
  const narrowed = {
    geo_locations: { custom_locations: [{ latitude: 1, longitude: 2, radius: 5, distance_unit: "mile" }] },
    age_min: 30, age_max: 45, genders: [1], flexible_spec: [{ interests: [{ id: "1", name: "Homebuyers" }] }],
  };

  it("opens age, gender, interests and radius to what Meta allows", () => {
    const { targeting, changed } = enforceSpecialCategoryTargeting(narrowed, ["HOUSING"]);
    expect(targeting).toMatchObject({ age_min: 18, geo_locations: { custom_locations: [{ radius: 15, distance_unit: "mile" }] } });
    expect(targeting).not.toHaveProperty("age_max");
    expect(targeting).not.toHaveProperty("genders");
    expect(targeting).not.toHaveProperty("flexible_spec");
    expect(changed).toEqual(["age_min", "age_max", "genders", "interests", "radius"]);
  });

  it("measures the radius floor in the location's own unit", () => {
    const km = { geo_locations: { custom_locations: [{ radius: 10, distance_unit: "kilometer" }] } };
    expect(enforceSpecialCategoryTargeting(km, ["FINANCIAL_PRODUCTS_SERVICES"]).targeting.geo_locations.custom_locations[0].radius).toBe(25);
  });

  it("leaves a campaign with no restricting category, or only politics, as it is", () => {
    expect(enforceSpecialCategoryTargeting(narrowed, []).targeting).toBe(narrowed);
    expect(enforceSpecialCategoryTargeting(narrowed, ["ISSUES_ELECTIONS_POLITICS"]).targeting).toBe(narrowed);
  });
});

describe("withoutLookalikes", () => {
  it("drops lookalikes under a restricted category and keeps the customer list itself", () => {
    const audiences = [{ id: "lal", role: "lookalike_1pct" }, { id: "past", role: "past_customers" }];
    expect(withoutLookalikes(audiences, ["EMPLOYMENT"]).map((a) => a.id)).toEqual(["past"]);
    expect(withoutLookalikes(audiences, [])).toBe(audiences);
  });
});

describe("specialCategoryCountries", () => {
  it("reads the countries the ad sets deliver in, with states and addresses counted as US", () => {
    expect(specialCategoryCountries([{ targeting: { countries: ["us", "CA"] } }])).toEqual(["US", "CA"]);
    expect(specialCategoryCountries([{ targeting: { regions: ["GA"] } }])).toEqual(["US"]);
    expect(specialCategoryCountries([{ targeting: { cities: [{ name: "Toronto", country: "CA" }] } }])).toEqual(["CA"]);
  });
});
