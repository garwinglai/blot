import { describe, it, expect } from "vitest";
import {
  ACTION_REGISTRY,
  RECOMMENDABLE_ACTION_KEYS,
  LIVE_ONLY_ACTION_KEYS,
  SPEND_UP_ACTION_KEYS,
  ENTITY_REQUIRED_ACTION_KEYS,
  getLever,
} from "../registry";

const sorted = (set) => [...set].sort();

describe("action registry — derived sets (single source for reason + guard)", () => {
  // If a registry flag changes, this catches the downstream effect on what the analyzer may
  // emit and how the guard gates it.
  it("RECOMMENDABLE = the analyzer's emit vocabulary (promote_winner folded out)", () => {
    expect(sorted(RECOMMENDABLE_ACTION_KEYS)).toEqual(
      sorted(new Set(["scale_budget", "reduce_budget", "kill_ad", "kill_adset", "refresh_creative", "placement_edit", "test_new_angle", "creative_rotation", "audience_edit", "geo_edit"])),
    );
  });
  it("LIVE_ONLY = live spend/kill moves (guard HARD_ACTIONS)", () => {
    expect(sorted(LIVE_ONLY_ACTION_KEYS)).toEqual(
      sorted(new Set(["scale_budget", "reduce_budget", "kill_ad", "kill_adset", "placement_edit", "test_new_angle", "creative_rotation", "audience_edit", "geo_edit"])),
    );
  });
  it("SPEND_UP = spend-raising moves (guard SCALE_UP_ACTIONS)", () => {
    expect(sorted(SPEND_UP_ACTION_KEYS)).toEqual(sorted(new Set(["scale_budget"])));
  });
  it("ENTITY_REQUIRED = moves needing a resolved target (guard ENTITY_REQUIRED_ACTIONS)", () => {
    expect(sorted(ENTITY_REQUIRED_ACTION_KEYS)).toEqual(sorted(new Set(["kill_ad", "kill_adset", "placement_edit", "creative_rotation", "audience_edit", "geo_edit"])));
  });
  it("optimization_event_change is advisory — event is immutable in place (verified live), needs a rebuild", () => {
    expect(getLever("optimization_event_change").advisory).toBe(true);
    expect(getLever("optimization_event_change").executable).toBe(false);
    expect(getLever("optimization_event_change").chat).toBeUndefined();
    expect(getLever("optimization_event_change").recommendable).toBeFalsy();
  });
});

describe("action registry — honesty invariants", () => {
  it("every executable lever (has chat) is not flagged advisory, and vice versa", () => {
    for (const lever of Object.values(ACTION_REGISTRY)) {
      if (lever.advisory) expect(lever.chat, `${lever.key} is advisory so must have no chat`).toBeUndefined();
    }
  });
  it("promote_winner is folded out — advisory, not recommendable, no executor", () => {
    const pw = getLever("promote_winner");
    expect(pw.advisory).toBe(true);
    expect(pw.chat).toBeUndefined();
    expect(pw.executor).toBeNull();
    expect(pw.recommendable).toBeFalsy(); // folded into scale_budget
  });
  it("refresh_creative resets learning (feeds the analyzer's learning-cost guidance)", () => {
    // Adding a fresh ad to a live ad set is a Meta significant edit → restarts learning.
    // If this flips to false, the prompt silently drops the learning-phase warning.
    expect(getLever("refresh_creative").resetsLearning).toBe(true);
  });
  it("external levers are advisory (never a fake Approve)", () => {
    for (const key of ["lp_change", "offer_change", "pixel_reconnect"]) {
      expect(getLever(key).advisory, `${key} should be advisory`).toBe(true);
      expect(getLever(key).recommendable, `${key} is not in the recommendation enum`).toBeFalsy();
    }
  });
});
