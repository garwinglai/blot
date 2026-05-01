import { describe, it, expect } from "vitest";
import {
  assertNoNumericLeak,
  assertCitationPresent,
  assertWithinFixLeverList,
  validateLlmOutput,
} from "../sharedGuards";

describe("sharedGuards — master §16 hard never-allowed list", () => {
  describe("assertNoNumericLeak", () => {
    it("passes on plain prose with citation", () => {
      expect(assertNoNumericLeak("The observed metric is below the band low.").ok).toBe(true);
    });
    it("flags currency", () => {
      expect(assertNoNumericLeak("CPA is around $45 right now.").ok).toBe(false);
    });
    it("flags percentages", () => {
      expect(assertNoNumericLeak("CTR dropped 12% this week.").ok).toBe(false);
    });
    it("flags bare 3+ digit numbers", () => {
      expect(assertNoNumericLeak("Spend hit 1500 yesterday.").ok).toBe(false);
    });
    it("allows small bare numbers (1-2 digits)", () => {
      expect(assertNoNumericLeak("Try the option observed in 3 of the last cycles.").ok).toBe(true);
    });
  });

  describe("assertCitationPresent", () => {
    it("passes when text references observed/band/input", () => {
      expect(assertCitationPresent("Observed hook rate is below band.").ok).toBe(true);
    });
    it("flags empty text", () => {
      expect(assertCitationPresent("").ok).toBe(false);
    });
    it("flags vague claims with no citation token", () => {
      expect(assertCitationPresent("Try changing the creative.").ok).toBe(false);
    });
    it("passes on markdown-style citation", () => {
      expect(assertCitationPresent("Per the playbook [1].").ok).toBe(true);
    });
  });

  describe("assertWithinFixLeverList", () => {
    it("passes for allowed lever", () => {
      expect(assertWithinFixLeverList("creative_rotation", ["creative_rotation", "lp_change"]).ok).toBe(true);
    });
    it("flags unknown lever", () => {
      expect(assertWithinFixLeverList("nuclear_option", ["creative_rotation"]).ok).toBe(false);
    });
    it("passes when allowedLevers list is empty (lever not constrained)", () => {
      expect(assertWithinFixLeverList("anything", []).ok).toBe(true);
    });
  });

  describe("validateLlmOutput", () => {
    it("composite passes when all guards pass", () => {
      const r = validateLlmOutput({ text: "The observed band low is being missed.", actionType: "creative_rotation", allowedLevers: ["creative_rotation"] });
      expect(r.ok).toBe(true);
    });
    it("returns first failure (numeric leak short-circuits)", () => {
      const r = validateLlmOutput({ text: "CPA is $45." });
      expect(r.ok).toBe(false);
      expect(r.reason).toContain("numeric_leak");
    });
  });
});
