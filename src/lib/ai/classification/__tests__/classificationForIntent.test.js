import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { classificationForIntent } from "../classifyMode";
import { MODES } from "../modeConstants";

describe("classificationForIntent", () => {
  it("answers what the classifier answers for a button's own words", () => {
    expect(classificationForIntent("campaign").mode).toBe(MODES.PLAN);
    // A creative is converse, per the classifier's own prompt.
    expect(classificationForIntent("creative").mode).toBe(MODES.CONVERSE);
    expect(classificationForIntent("campaign").new_campaign_intent).toBe(false);
  });

  it("falls through to the classifier for anything else", () => {
    expect(classificationForIntent(null)).toBeNull();
    expect(classificationForIntent("analyze")).toBeNull();
    expect(classificationForIntent("anything")).toBeNull();
  });

  it("is only used where the classifier has nothing else to answer", () => {
    const route = readFileSync(join(process.cwd(), "src/app/api/chat/stream/route.js"), "utf8");
    expect(route).toMatch(/!hasPlanInConversation && !viewedCampaignId\s*\? classificationForIntent\(intent\)/);
    // A build already under way still wins over a button's intent.
    expect(route.indexOf("} else if (buildingBeforePlan) {")).toBeLessThan(route.indexOf("} else if (intentClassification) {"));
  });
});
