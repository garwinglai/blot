/**
 * A campaign asked for in chat is Blot's to build, and that is recorded once —
 * never over the top of work already underway.
 *
 * The chat used to answer with a "who builds this?" fork. Typing the ask to Blot
 * already answers it, so the round trip is gone and this predicate decides where
 * the stamp lands instead. Every clause is a way it could land on the wrong thing.
 */

import { describe, it, expect } from "vitest";
import { startsBlotBuild } from "../startsBlotBuild";

describe("a campaign asked for in chat", () => {
  it("starts a Blot build when the chat has nothing started", () => {
    expect(startsBlotBuild({ classifiedMode: "plan" })).toBe(true);
  });

  it("stays out of questions and campaign analysis", () => {
    expect(startsBlotBuild({ classifiedMode: "converse" })).toBe(false);
    expect(startsBlotBuild({ classifiedMode: "analyze" })).toBe(false);
    expect(startsBlotBuild({})).toBe(false);
  });
});

describe("never over the top of work already underway", () => {
  it("leaves a campaign-pinned chat alone", () => {
    expect(startsBlotBuild({ classifiedMode: "plan", campaignId: "camp_1" })).toBe(false);
  });

  // Intake answers ("$50 a day, let's go") classify as plan intent turn after
  // turn — this is the clause that stops a re-stamp landing mid-answer.
  it("leaves a part-answered intake alone", () => {
    expect(startsBlotBuild({ classifiedMode: "plan", midPlanLock: true })).toBe(false);
  });

  it("leaves a chat that already has a plan alone", () => {
    expect(startsBlotBuild({ classifiedMode: "plan", hasPlanInConversation: true })).toBe(false);
  });

  it("leaves the owner alone while they work on the campaign on screen", () => {
    expect(startsBlotBuild({ classifiedMode: "plan", campaignOnScreen: true })).toBe(false);
    expect(startsBlotBuild({ classifiedMode: "plan", campaignOnScreen: true, newCampaignIntent: false })).toBe(false);
  });
});

describe("a new campaign asked for over one that is open", () => {
  // "Create a campaign for @Blot" with a draft from last week still open. Being on
  // screen is not the ask, so the new one is Blot's to build.
  it("is Blot's to build", () => {
    expect(startsBlotBuild({ classifiedMode: "plan", campaignOnScreen: true, newCampaignIntent: true })).toBe(true);
  });

  it("still never interrupts work already underway in the chat", () => {
    expect(startsBlotBuild({ classifiedMode: "plan", campaignOnScreen: true, newCampaignIntent: true, hasPlanInConversation: true }))
      .toBe(false);
  });
});

describe("recorded once per chat", () => {
  it("does not re-stamp a chat that already has a build method", () => {
    expect(startsBlotBuild({ classifiedMode: "plan", alreadyRecorded: true })).toBe(false);
  });

  // The "+ Campaign" modal answers the fork itself and hands the fresh chat a turn
  // that already carries "blot". Nothing left to record.
  it("does not re-stamp a turn that arrived carrying the choice", () => {
    expect(startsBlotBuild({ classifiedMode: "plan", pickedThisTurn: true })).toBe(false);
  });
});
