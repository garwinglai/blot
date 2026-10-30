/**
 * An audience or location change that cannot hold on Meta is refused with the sentence the model
 * reads, never sent to run and reported "Done".
 */
import { describe, it, expect } from "vitest";
import { audiencePayload, geoPayload } from "../editAdSetPayload";

describe("audiencePayload", () => {
  it("sends only what changes, the rest kept live", () => {
    const { payload, warnings } = audiencePayload({ age_min: 25 });
    expect(payload).toMatchObject({ edit: "audience", keepUnset: true, ageMin: 25, age_min: 25 });
    expect(payload.advantage).toBeUndefined();
    expect(payload.genders).toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it("turns Advantage+ off for a gender or maximum age, and says so on the card", () => {
    const w = audiencePayload({ genders: "women" });
    expect(w.payload).toMatchObject({ genders: [2], advantage: false, advantage_audience: false });
    expect(w.warnings[0].headline).toMatch(/turns off Advantage\+/);
    expect(audiencePayload({ age_max: 44 }).payload.advantage).toBe(false);
  });

  it("refuses gender with Advantage+ explicitly on, a real contradiction", () => {
    expect(audiencePayload({ genders: "women", advantage_audience: true }).error).toMatch(/Ask the owner/);
  });

  it("takes gender with Advantage+ already passed off, without a second warning", () => {
    expect(audiencePayload({ genders: "women", advantage_audience: false }).warnings).toEqual([]);
    const ok = audiencePayload({ genders: "women", age_max: 44, advantage_audience: false });
    expect(ok.payload).toMatchObject({ genders: [2], ageMax: 44, advantage: false, genders_label: "women" });
  });

  it("allows 'all genders' under Advantage+", () => {
    expect(audiencePayload({ genders: "all" }).payload.genders).toEqual([]);
  });

  it("caps a minimum above 25 at 25 when Advantage+ stays on, says so, and records 25", () => {
    const explicit = audiencePayload({ age_min: 30, advantage_audience: true });
    expect(explicit.warnings[0].headline).toMatch(/25/);
    expect(explicit.payload).toMatchObject({ ageMin: 25, age_min: 25 });
    // Left unchanged, Advantage+ keeps its live value: on here, so the cap applies too.
    const live = audiencePayload({ age_min: 30 }, { liveAdvantage: true });
    expect(live.payload.ageMin).toBe(25);
    expect(live.warnings[0].text).toMatch(/Holding 30 means turning Advantage\+ audience off/);
  });

  it("keeps a minimum above 25 when Advantage+ is off or unknown", () => {
    expect(audiencePayload({ age_min: 30 }, { liveAdvantage: false }).payload.ageMin).toBe(30);
    expect(audiencePayload({ age_min: 30 }).payload.ageMin).toBe(30);
  });

  it("refuses an empty change", () => {
    expect(audiencePayload({}).error).toBeTruthy();
  });
});

describe("geoPayload", () => {
  it("countries become a countries intent", () => {
    expect(geoPayload({ countries: ["us", "CA"] }).payload).toEqual({
      edit: "geo", intent: { type: "countries", countries: ["US", "CA"] }, countries: ["US", "CA"],
    });
  });

  it("US states become a states intent, with or without the US- prefix", () => {
    expect(geoPayload({ us_states: ["US-TX", "ca"] }).payload).toMatchObject({
      intent: { type: "states", states: ["TX", "CA"] }, us_states: ["TX", "CA"],
    });
  });

  it("refuses both kinds at once, neither, or a code that is not two letters", () => {
    expect(geoPayload({ countries: ["US"], us_states: ["TX"] }).error).toBeTruthy();
    expect(geoPayload({}).error).toBeTruthy();
    expect(geoPayload({ countries: ["USA"] }).error).toMatch(/USA/);
  });
});
