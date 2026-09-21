/**
 * ⚠️ THIS IS WHERE TARGETING DRIFT DETECTION EITHER WORKS OR CRIES WOLF. The plan and
 * Meta describe the same switch in different spellings, and the plan disagrees with
 * ITSELF across three versions. Every one of those has to land on the same word, or a
 * daily agent reports a change every morning on a campaign nobody touched.
 */
import { describe, it, expect } from "vitest";
import {
  planPlacementMode, planAudienceMode, livePlacementMode, liveAudienceMode,
  labelPlacementMode, ADVANTAGE, MANUAL,
} from "../planTargeting";

const withAdSet = (adSet) => ({ campaigns: [{ ad_sets: [{ meta_adset_id: "as1", ...adSet }] }] });

describe("planPlacementMode", () => {
  it("reads an absent publisher_platforms as Advantage+, not as unknown", () => {
    // ⚠️ That absence is exactly what push.js sends to mean automatic, so for a
    // Blot-built ad set it IS the recorded intent.
    expect(planPlacementMode(withAdSet({ targeting: {} }), "as1")).toBe(ADVANTAGE);
    expect(planPlacementMode(withAdSet({}), "as1")).toBe(ADVANTAGE);
    expect(planPlacementMode(withAdSet({ targeting: { publisher_platforms: [] } }), "as1")).toBe(ADVANTAGE);
  });

  it("reads a chosen platform list as manual", () => {
    expect(planPlacementMode(withAdSet({ targeting: { publisher_platforms: ["facebook"] } }), "as1")).toBe(MANUAL);
  });

  it("returns null for an ad set the plan does not contain", () => {
    expect(planPlacementMode(withAdSet({}), "as9")).toBeNull();
    expect(planPlacementMode(null, "as1")).toBeNull();
  });

  it("finds an ad set in the v5 audience shape", () => {
    // The third plan shape. A reader that knows only two fails silently here.
    const pd = { audience: { ad_sets: [{ meta_adset_id: "as1", targeting: { publisher_platforms: ["facebook"] } }] } };
    expect(planPlacementMode(pd, "as1")).toBe(MANUAL);
  });
});

describe("planAudienceMode — three spellings of one switch", () => {
  it("reads the v5 boolean on the ad set", () => {
    expect(planAudienceMode(withAdSet({ advantage_audience: true }), "as1")).toBe(ADVANTAGE);
    expect(planAudienceMode(withAdSet({ advantage_audience: false }), "as1")).toBe(MANUAL);
  });

  it("reads the boolean nested under targeting", () => {
    expect(planAudienceMode(withAdSet({ targeting: { advantage_audience: true } }), "as1")).toBe(ADVANTAGE);
    expect(planAudienceMode(withAdSet({ targeting: { advantage_audience: false } }), "as1")).toBe(MANUAL);
  });

  it("reads the v4 numeric under targeting_automation", () => {
    const on = withAdSet({ targeting: { targeting_automation: { advantage_audience: 1 } } });
    const off = withAdSet({ targeting: { targeting_automation: { advantage_audience: 0 } } });
    expect(planAudienceMode(on, "as1")).toBe(ADVANTAGE);
    // ⚠️ 0 must read as manual, not as absent. Treated as absent it would never be
    // compared, and an owner switching Advantage+ ON would go unnoticed.
    expect(planAudienceMode(off, "as1")).toBe(MANUAL);
  });

  it("returns null when the plan records nothing, rather than guessing manual", () => {
    // Unlike placements there is no single value Blot always pushes, so a guess here
    // would invent a change out of a plan that never expressed a preference.
    expect(planAudienceMode(withAdSet({ targeting: {} }), "as1")).toBeNull();
  });
});

describe("the live side", () => {
  it("maps Meta's placement wording onto the same vocabulary", () => {
    expect(livePlacementMode({ mode: "advantage_plus_automatic" })).toBe(ADVANTAGE);
    expect(livePlacementMode({ mode: "manual" })).toBe(MANUAL);
  });

  it("returns null when Meta told us nothing", () => {
    // An ad set whose targeting did not come back is not an ad set that changed.
    expect(livePlacementMode(null)).toBeNull();
    expect(liveAudienceMode(null)).toBeNull();
    expect(liveAudienceMode({ mode: null })).toBeNull();
  });

  it("passes Meta's audience mode through", () => {
    expect(liveAudienceMode({ mode: "advantage_plus" })).toBe(ADVANTAGE);
    expect(liveAudienceMode({ mode: "manual" })).toBe(MANUAL);
  });
});

describe("labels", () => {
  it("says what each mode means without jargon", () => {
    expect(labelPlacementMode(ADVANTAGE)).toBe("Advantage+ (all placements)");
    expect(labelPlacementMode(MANUAL)).toBe("manually chosen placements");
    expect(labelPlacementMode(null)).toBe("not set");
  });
});
