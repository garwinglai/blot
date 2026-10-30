import { describe, it, expect } from "vitest";
import {
  applyAudience, applyGeo, applyInterests, applyCustomAudiences, applyLanguages,
  applyPlacements, applyTargetingEdit,
} from "../liveTargetingEdit";

// The spec a real ad set comes back with: several fields, only one of which any edit touches.
const LIVE = {
  geo_locations: { countries: ["US"] },
  age_min: 25,
  age_max: 54,
  genders: [2],
  publisher_platforms: ["facebook", "instagram"],
  instagram_positions: ["stream", "story"],
  excluded_custom_audiences: [{ id: "900" }],
  flexible_spec: [{ interests: [{ id: "1", name: "Yoga" }] }],
  targeting_automation: { advantage_audience: 0 },
};

describe("every edit keeps the rest of the spec — Meta replaces targeting wholesale", () => {
  it("changing the age does not drop the locations, the placements or the exclusions", () => {
    const next = applyAudience(LIVE, { advantage: false, ageMin: 30, ageMax: 60, genders: [2] });
    expect(next.geo_locations).toEqual({ countries: ["US"] });
    expect(next.publisher_platforms).toEqual(["facebook", "instagram"]);
    expect(next.excluded_custom_audiences).toEqual([{ id: "900" }]);
    expect(next.flexible_spec).toEqual(LIVE.flexible_spec);
  });

  it("never mutates the spec it was handed", () => {
    applyAudience(LIVE, { advantage: true, ageMin: 21 });
    applyPlacements(LIVE, { automatic: true });
    expect(LIVE.age_max).toBe(54);
    expect(LIVE.instagram_positions).toEqual(["stream", "story"]);
  });
});

describe("applyAudience — Advantage+ obeys a minimum age and nothing else", () => {
  it("turning it on clears the maximum and the genders, because Meta ignores them", () => {
    const next = applyAudience(LIVE, { advantage: true, ageMin: 21 });
    expect(next.targeting_automation.advantage_audience).toBe(1);
    expect(next.age_min).toBe(21);
    expect(next).not.toHaveProperty("age_max");
    expect(next).not.toHaveProperty("genders");
  });

  it("caps the minimum at 25, which is Meta's own ceiling on the one control it honours", () => {
    expect(applyAudience(LIVE, { advantage: true, ageMin: 45 }).age_min).toBe(25);
  });

  it("18 is Meta's floor, so it stores as no restriction rather than a setting", () => {
    expect(applyAudience(LIVE, { advantage: true, ageMin: 0 }).age_min).toBe(18);
  });

  it("turning it off makes the range hard and sends both ends", () => {
    const next = applyAudience(LIVE, { advantage: false, ageMin: 30, ageMax: 45, genders: [1] });
    expect(next.targeting_automation.advantage_audience).toBe(0);
    expect(next.age_min).toBe(30);
    expect(next.age_max).toBe(45);
    expect(next.genders).toEqual([1]);
  });

  it("both genders is all genders, which Meta reads as no gender key at all", () => {
    expect(applyAudience(LIVE, { advantage: false, ageMin: 18, ageMax: 65, genders: [1, 2] }))
      .not.toHaveProperty("genders");
  });
});

describe("applyGeo — one location type, never an empty one", () => {
  it("replaces geo_locations wholesale so states do not sit beside a country", () => {
    const next = applyGeo(LIVE, { regions: [{ key: "3847" }] });
    expect(next.geo_locations).toEqual({ regions: [{ key: "3847" }] });
  });
  it("refuses an empty location instead of leaving an ad set with nowhere to run", () => {
    expect(() => applyGeo(LIVE, { countries: [] })).toThrow(/nowhere to run/);
    expect(() => applyGeo(LIVE, null)).toThrow();
  });
});

describe("applyInterests", () => {
  it("writes flexible_spec and clears the legacy flat list so the two cannot union", () => {
    const next = applyInterests({ ...LIVE, interests: [{ id: "old", name: "Old" }] },
      [{ id: "2", name: "Pilates" }]);
    expect(next.flexible_spec).toEqual([{ interests: [{ id: "2", name: "Pilates" }] }]);
    expect(next).not.toHaveProperty("interests");
  });
  it("empty is broad delivery, and it removes the key rather than sending an empty one", () => {
    expect(applyInterests(LIVE, [])).not.toHaveProperty("flexible_spec");
  });
  it("drops an interest with no name, which Meta refuses", () => {
    expect(applyInterests(LIVE, [{ id: "3" }, { id: "4", name: "Running" }]).flexible_spec)
      .toEqual([{ interests: [{ id: "4", name: "Running" }] }]);
  });
});

describe("applyCustomAudiences — Meta rejects an id in both lists", () => {
  it("an id in both is kept only as an exclusion, since excluding is the stronger intent", () => {
    const next = applyCustomAudiences(LIVE, { include: ["1", "2"], exclude: ["2"] });
    expect(next.custom_audiences).toEqual([{ id: "1" }]);
    expect(next.excluded_custom_audiences).toEqual([{ id: "2" }]);
  });
  it("clearing both removes the keys rather than sending empty lists", () => {
    const next = applyCustomAudiences(LIVE, { include: [], exclude: [] });
    expect(next).not.toHaveProperty("custom_audiences");
    expect(next).not.toHaveProperty("excluded_custom_audiences");
  });
});

describe("applyLanguages", () => {
  it("sends the raw numeric keys Meta wants, deduped", () => {
    expect(applyLanguages(LIVE, [{ key: 6 }, { key: 6 }, { key: 24 }]).locales).toEqual([6, 24]);
  });
  it("empty means every language, so the restriction is removed", () => {
    expect(applyLanguages({ ...LIVE, locales: [6] }, [])).not.toHaveProperty("locales");
  });
});

describe("applyPlacements — empty is not automatic on an update", () => {
  it("widening to Advantage+ names every platform, because Meta rejects an empty list", () => {
    const next = applyPlacements(LIVE, { automatic: true });
    expect(next.publisher_platforms.length).toBeGreaterThan(1);
    expect(next.publisher_platforms).toContain("facebook");
    expect(next).not.toHaveProperty("instagram_positions");
  });
  it("clears stale position keys for a platform that is no longer running", () => {
    const next = applyPlacements(LIVE, { automatic: false, platforms: ["facebook"] });
    expect(next.publisher_platforms).toEqual(["facebook"]);
    expect(next).not.toHaveProperty("instagram_positions");
  });
  it("stores a position list only when it is a strict subset — full means all of them", () => {
    const next = applyPlacements(LIVE, {
      automatic: false, platforms: ["instagram"], positions: { instagram: ["stream"] },
    });
    expect(next.instagram_positions).toEqual(["stream"]);
  });
  it("refuses a placement list with nothing in it", () => {
    expect(() => applyPlacements(LIVE, { automatic: false, platforms: [] })).toThrow(/at least one/);
  });
});

describe("applyTargetingEdit — the one door", () => {
  it("routes each kind to its merge", () => {
    expect(applyTargetingEdit(LIVE, "languages", { locales: [6] }).locales).toEqual([6]);
    expect(applyTargetingEdit(LIVE, "geo", { geoLocations: { countries: ["CA"] } }).geo_locations)
      .toEqual({ countries: ["CA"] });
  });
  it("refuses a kind it has no merge for, rather than writing nothing and reporting success", () => {
    expect(() => applyTargetingEdit(LIVE, "conversion_event", {})).toThrow(/Unsupported/);
  });
});

describe("audienceFromLive — a partial change keeps what it leaves out", () => {
  const live = { age_min: 21, age_max: 50, genders: [2], targeting_automation: { advantage_audience: 0 }, geo_locations: { countries: ["US"] } };

  it("raising the minimum age keeps Advantage+ off, the maximum and the gender", () => {
    const t = applyTargetingEdit(live, "audience", { keepUnset: true, ageMin: 25 });
    expect(t).toMatchObject({ age_min: 25, age_max: 50, genders: [2], targeting_automation: { advantage_audience: 0 } });
    expect(t.geo_locations).toEqual({ countries: ["US"] });
  });

  it("without keepUnset the form's full payload rules, as before", () => {
    const t = applyTargetingEdit(live, "audience", { ageMin: 25 });
    expect(t.targeting_automation.advantage_audience).toBe(1);
  });
});
