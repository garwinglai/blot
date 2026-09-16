/**
 * The fork is asked once, and never over the top of work already underway.
 *
 * The card exists so a campaign asked for in chat gets the same choice the
 * "+ Campaign" button gives. Every clause here is a way that question could
 * arrive at the wrong moment instead.
 */

import { describe, it, expect } from "vitest";
import { shouldAskBuildMethod } from "../shouldAskBuildMethod";

describe("asking who builds the campaign", () => {
  it("asks when the owner asks for a campaign in a chat with nothing started", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan" })).toBe(true);
  });

  it("stays quiet on questions and on campaign analysis", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "converse" })).toBe(false);
    expect(shouldAskBuildMethod({ classifiedMode: "analyze" })).toBe(false);
    expect(shouldAskBuildMethod({})).toBe(false);
  });
});

describe("never over the top of work already underway", () => {
  it("leaves a campaign-pinned chat alone", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan", campaignId: "camp_1" })).toBe(false);
  });

  // Intake answers ("$50 a day, let's go") classify as plan intent turn after
  // turn — this is the clause that stops the card landing mid-answer.
  it("leaves a part-answered intake alone", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan", midPlanLock: true })).toBe(false);
  });

  it("leaves a chat that already has a plan alone", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan", hasPlanInConversation: true })).toBe(false);
  });

  it("leaves the owner alone while they work on the campaign on screen", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan", campaignOnScreen: true })).toBe(false);
    expect(shouldAskBuildMethod({ classifiedMode: "plan", campaignOnScreen: true, newCampaignIntent: false })).toBe(false);
  });
});

describe("a new campaign asked for over one that is open", () => {
  // "Create a campaign for @Blot" with a draft from last week still open. Being on
  // screen is not the ask, so the owner still gets to say who builds the new one.
  it("still asks who builds it", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan", campaignOnScreen: true, newCampaignIntent: true })).toBe(true);
  });

  it("still never interrupts work already underway in the chat", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan", campaignOnScreen: true, newCampaignIntent: true, hasPlanInConversation: true }))
      .toBe(false);
  });
});

describe("asked once per chat", () => {
  it("does not come back after it has been put up", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan", alreadyAsked: true })).toBe(false);
  });

  // "Go ahead and build it" is the answer to the card, and it reads as plan
  // intent. Without this the answer would be met with the same question.
  it("does not re-ask on the turn that answers it", () => {
    expect(shouldAskBuildMethod({ classifiedMode: "plan", pickedThisTurn: true })).toBe(false);
  });
});
