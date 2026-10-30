import { describe, it, expect } from "vitest";
import { describeAdSetChange, describeAudience, describePlatforms } from "../describeAdSetChange";
import { audiencePayload } from "@/lib/ai/agents/analyst/tools/editAdSetPayload";

describe("describeAdSetChange", () => {
  it("says what runs, from the values, not a sentence the model wrote", () => {
    // Asked for 30 with Advantage+ staying on: the payload holds 25, so the card says 25.
    const { payload } = audiencePayload({ age_min: 30 }, { liveAdvantage: true });
    expect(describeAdSetChange("audience", { ...payload, genders: payload.genders_label })).toBe("Minimum age 25");
  });

  it("names every part an audience change touches, and only those", () => {
    expect(describeAudience({ age_min: 25, age_max: 44, genders: "women", advantage_audience: false }))
      .toBe("ages 25 to 44, women only, Advantage+ audience off");
    expect(describeAdSetChange("audience", { genders: "women", advantage_audience: false })).toBe("Women only, Advantage+ audience off");
  });

  it("locations and placements", () => {
    expect(describeAdSetChange("geo", { us_states: ["TX", "CA"] })).toBe("Run only in TX, CA");
    expect(describeAdSetChange("placements", { publisher_platforms: ["facebook"] })).toBe("Run on Facebook");
    expect(describePlatforms(["facebook", "instagram", "audience_network", "messenger"])).toBe("all placements (Advantage+)");
  });
});
