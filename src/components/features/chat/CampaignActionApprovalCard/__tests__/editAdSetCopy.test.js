import { describe, it, expect } from "vitest";
import { editAdSetVerb, editAdSetResult } from "../editAdSetCopy";

describe("editAdSetCopy", () => {
  it("titles the card by what the edit changes", () => {
    expect(editAdSetVerb("audience")).toBe("Change who this ad set reaches");
    expect(editAdSetVerb(undefined)).toBe("Change where this ad set runs");
  });

  it("reports the audience Meta read back, not what was asked", () => {
    const data = { result: { targeting: { age_min: 25, age_max: 44, genders: [2], targeting_automation: { advantage_audience: 0 } } } };
    expect(editAdSetResult({ edit: "audience" }, data)).toBe("Now reaching ages 25 to 44, women only, Advantage+ audience off. Meta is re-learning.");
    expect(editAdSetResult({ edit: "geo", us_states: ["TX"] }, {})).toBe("Now running in TX. Meta is re-learning.");
    expect(editAdSetResult({ edit: "placements" }, {})).toBeNull();
  });
});
