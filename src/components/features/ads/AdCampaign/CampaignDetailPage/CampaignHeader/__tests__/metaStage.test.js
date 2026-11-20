import { describe, it, expect } from "vitest";
import { metaStage } from "../metaStage";
import { normalizeLearningStatus } from "@/services/meta/adsets/transform";
import { adSetHealth } from "../../shared/adSetHealth";

const NOW = Date.parse("2026-11-20T07:00:00Z");
const HOUR = 3600_000;
const ago = (ms) => new Date(NOW - ms).toISOString();
const set = (learningStatus, status = "Active") => ({ status, learningStatus });

describe("metaStage: the header says what Ads Manager's Delivery column says", () => {
  // The 2026-11-19 launch: 44 minutes in, 6 impressions, $0.37 spent, and Ads
  // Manager still said Preparing while Blot said "Live on Meta".
  it("calls a fresh launch with no learning stage yet Preparing", () => {
    expect(metaStage([set(null)], ago(44 * 60_000), NOW)).toBe("preparing");
  });

  it("never leaves a campaign on Preparing past 24 hours", () => {
    expect(metaStage([set(null)], ago(25 * HOUR), NOW)).toBeNull();
  });

  it("does not guess Preparing without a start time", () => {
    expect(metaStage([set(null)], null, NOW)).toBeNull();
  });

  it("reads Learning and Learning limited from the ad sets", () => {
    expect(metaStage([set("LEARNING")], ago(2 * HOUR), NOW)).toBe("learning");
    expect(metaStage([set("LEARNING_LIMITED")], ago(5 * 24 * HOUR), NOW)).toBe("learning_limited");
    expect(metaStage([set("LEARNING_LIMITED"), set("LEARNING")], ago(HOUR), NOW)).toBe("learning");
  });

  it("is plain live once learning is done", () => {
    expect(metaStage([set("SUCCESS")], ago(HOUR), NOW)).toBeNull();
  });

  // A paused ad set's stage says nothing about what is delivering.
  it("ignores ad sets that are not running", () => {
    expect(metaStage([set("LEARNING", "Paused")], ago(30 * HOUR), NOW)).toBeNull();
    expect(metaStage([], ago(HOUR), NOW)).toBeNull();
  });
});

describe("Learning limited reaches the screen", () => {
  // Meta sends FAIL. Every reader checked LEARNING_LIMITED, so it never showed.
  it("names Meta's FAIL as LEARNING_LIMITED", () => {
    expect(normalizeLearningStatus("FAIL")).toBe("LEARNING_LIMITED");
    expect(normalizeLearningStatus("LEARNING")).toBe("LEARNING");
    expect(normalizeLearningStatus(undefined)).toBeNull();
  });

  it("shows it on the ad set card", () => {
    const adset = { status: "Active", learningStatus: "LEARNING_LIMITED", isLearning: false, createdTime: ago(HOUR) };
    expect(adSetHealth(adset, undefined)?.label).toBe("Learning limited");
  });
});
