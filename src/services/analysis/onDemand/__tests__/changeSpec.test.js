/**
 * The card holds the analysis's exact change, kept to the parts each move can use.
 */
import { describe, it, expect } from "vitest";
import { changeSpec } from "../changeSpec";

const blank = { summary: "", budget: 0, audience: "", age_min: 0, age_max: 0, targets: [] };
const rec = (action_type, change) => ({ action_type, change: { ...blank, ...change } });

describe("changeSpec", () => {
  it("keeps a budget move's amount in cents", () => {
    expect(changeSpec(rec("scale_budget", { summary: "Raise the daily budget from $100 to $115", budget: 115 })))
      .toEqual({ summary: "Raise the daily budget from $100 to $115", budget_cents: 11500 });
  });

  it("never puts an angle on a creative card: the owner picks it in chat", () => {
    expect(changeSpec(rec("refresh_creative", { summary: "Add a challenger to Broad", budget: 50, angle: "before-after", hook: "Day 1 vs day 14" })))
      .toEqual({ summary: "Add a challenger to Broad" });
  });

  it("keeps a new ad set's audience call, budget and ages", () => {
    const out = changeSpec(rec("test_new_angle", { summary: "s", budget: 60, audience: "Same as Broad, ages 25 to 44", age_min: 25, age_max: 44 }));
    expect(out).toEqual({ summary: "s", budget_cents: 6000, audience: "Same as Broad, ages 25 to 44", age_min: 25, age_max: 44 });
  });

  it("drops an age range that cannot hold", () => {
    const out = changeSpec(rec("test_new_angle", { age_min: 40, age_max: 30 }));
    expect(out.age_min).toBe(40);
    expect(out.age_max).toBeUndefined();
  });

  it("keeps only placements chat can set", () => {
    expect(changeSpec(rec("placement_edit", { targets: ["Facebook", "instagram", "tiktok"] })).publisher_platforms)
      .toEqual(["facebook", "instagram"]);
  });

  it("names refs in the summary", () => {
    const named = (s) => s.replace("adset:0", "Broad");
    expect(changeSpec(rec("kill_adset", { summary: "Pause adset:0" }), named).summary).toBe("Pause Broad");
  });

  it("survives a read with no change block at all", () => {
    expect(changeSpec({ action_type: "kill_ad" })).toEqual({});
  });
});

describe("changeSpec — audience and location moves", () => {
  const change = (c) => ({ summary: "s", budget: 0, audience: "", age_min: 0, age_max: 0, targets: [], ...c });

  it("keeps only what an audience_edit changes", () => {
    expect(changeSpec({ action_type: "audience_edit", change: change({ age_min: 25 }) })).toEqual({ summary: "s", age_min: 25 });
    expect(changeSpec({ action_type: "audience_edit", change: change({ targets: ["Women", "advantage_off"], age_max: 44 }) }))
      .toEqual({ summary: "s", genders: "women", advantage_audience: false, age_max: 44 });
  });

  it("a geo_edit holds countries or US states, never a mix", () => {
    expect(changeSpec({ action_type: "geo_edit", change: change({ targets: ["us", "CA"] }) })).toEqual({ summary: "s", countries: ["US", "CA"] });
    expect(changeSpec({ action_type: "geo_edit", change: change({ targets: ["US-TX", "US-CA"] }) })).toEqual({ summary: "s", us_states: ["TX", "CA"] });
    expect(changeSpec({ action_type: "geo_edit", change: change({ targets: ["US", "US-TX"] }) })).toEqual({ summary: "s" });
  });

  it("ignores audience fields on moves that do not use them", () => {
    expect(changeSpec({ action_type: "scale_budget", change: change({ targets: ["women", "US"] }) })).toEqual({ summary: "s" });
  });
});
