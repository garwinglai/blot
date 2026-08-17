/**
 * The review checkpoint for an unsettled location.
 *
 * The deal this change made: Blot BUILDS the draft and the creative for a local
 * business whose address it never got, instead of refusing six times and shipping
 * nothing (Lolliday, 2026-08-16). What pays for that leniency is this check — the
 * launch, and only the launch, stops until there is a real location.
 *
 * So these tests are the other half of a bargain. If this file goes green while
 * the blocker is gone, a local campaign can reach Meta with nowhere to run.
 */

import { describe, it, expect } from "vitest";
import { runPreLaunchChecks } from "../preLaunchChecks";

// No accessToken/adAccountId → no Meta calls; the geo check runs before any
// network work precisely so it can never be skipped by a connection problem.
const NO_META = { accessToken: null, adAccountId: null };

const adSet = (targeting) => ({ ad_sets: [{ targeting }] });

describe("pre-launch geo check", () => {
  it("blocks the launch when the location was never resolved", async () => {
    const res = await runPreLaunchChecks(
      adSet({ geo_unresolved: true, countries: [], regions: [], cities: [], custom_locations: [] }),
      NO_META,
    );
    const geo = res.blockers.find((b) => b.type === "geo");
    expect(geo).toBeDefined();
    expect(res.pass).toBe(false);
    // The owner has to know what to DO, not just that something is wrong.
    expect(geo.reason).toMatch(/address|cities/i);
    expect(geo.steps.length).toBeGreaterThan(0);
  });

  it("blocks an ad set whose targeting is simply empty, flag or no flag", async () => {
    const res = await runPreLaunchChecks(
      adSet({ countries: [], regions: [], cities: [], custom_locations: [] }),
      NO_META,
    );
    expect(res.blockers.some((b) => b.type === "geo")).toBe(true);
  });

  it("passes a city-targeted campaign — the whole point of the change", async () => {
    const res = await runPreLaunchChecks(
      adSet({ countries: [], regions: [], cities: [{ key: "2420379", name: "Atlanta" }], custom_locations: [] }),
      NO_META,
    );
    expect(res.blockers.some((b) => b.type === "geo")).toBe(false);
  });

  it("passes a radius campaign", async () => {
    const res = await runPreLaunchChecks(
      adSet({ countries: [], regions: [], custom_locations: [{ latitude: 33.7, longitude: -84.4, radius: 25 }] }),
      NO_META,
    );
    expect(res.blockers.some((b) => b.type === "geo")).toBe(false);
  });

  it("passes a plain national campaign", async () => {
    const res = await runPreLaunchChecks(adSet({ countries: ["US"], regions: [], custom_locations: [] }), NO_META);
    expect(res.blockers.some((b) => b.type === "geo")).toBe(false);
  });

  it("stays quiet on a plan carrying no ad sets, which is a different problem", async () => {
    const res = await runPreLaunchChecks({ ad_sets: [] }, NO_META);
    expect(res.blockers.some((b) => b.type === "geo")).toBe(false);
  });
});
