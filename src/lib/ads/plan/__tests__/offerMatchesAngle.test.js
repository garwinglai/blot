/**
 * An angle passed as an offer ends the test, silently: renderOfferDirective puts
 * a campaign-wide offer in every ad's copy, so if one angle (e.g. a guarantee
 * like the one below) is misclassified as the offer, every ad ends up arguing
 * that angle's point instead of running its own.
 *
 * ⚠️ It reports, it does not block. A genuine campaign-wide deal can also be one
 * ad's headline. Being wrong here costs a sentence of explanation; blocking
 * would cost a real offer. So the bar is deliberately high and the caller tells
 * the owner.
 */

import { describe, it, expect } from "vitest";
import { offerMatchesAngle, distinctiveWords } from "../offerMatchesAngle";

const ANGLES = [
  { label: "Automation - brand kit", hook: "What if your Meta ads ran themselves?" },
  { label: "Still losing money on Meta ads?", hook: "Still losing money on Meta ads?" },
  {
    label: "3-month AI challenge + refund guarantee",
    hook: "Run Blot for 3 months. If your ads don't earn back the fee, we refund it.",
  },
];

describe("the campaign that lost its test", () => {
  it("catches the guarantee that was really angle 3", () => {
    const hit = offerMatchesAngle(
      "3-month challenge: if your ads don't earn back your subscription fee, we refund it",
      ANGLES,
    );
    expect(hit).toBeTruthy();
    expect(hit.index).toBe(2);
    expect(hit.label).toBe("3-month AI challenge + refund guarantee");
  });

  it("names the angle so the owner recognises it in the note", () => {
    const hit = offerMatchesAngle("refund your subscription fee if ads don't earn it back", ANGLES);
    expect(hit.label).toContain("refund guarantee");
  });
});

describe("a real promotion is left alone", () => {
  // ⚠️ A genuine campaign-wide deal must not be reported as a mis-filed angle,
  // or the note becomes noise and gets ignored.
  it("does not flag a discount that no angle argues", () => {
    expect(offerMatchesAngle("20% off your first order", ANGLES)).toBeNull();
    expect(offerMatchesAngle("Free shipping over $49", ANGLES)).toBeNull();
  });

  it("does not flag an offer that merely shares a common word", () => {
    expect(offerMatchesAngle("Free onboarding call with every annual plan", ANGLES)).toBeNull();
  });

  // Two-word offers carry no distinctive overlap to measure, and a promotion that
  // short is a promotion, not a restated angle.
  it("stays quiet on offers too short to judge", () => {
    expect(offerMatchesAngle("20% off", ANGLES)).toBeNull();
    expect(offerMatchesAngle("", ANGLES)).toBeNull();
    expect(offerMatchesAngle(null, ANGLES)).toBeNull();
  });

  it("stays quiet when there are no angles to compare against", () => {
    expect(offerMatchesAngle("3-month challenge with a full refund guarantee", [])).toBeNull();
    expect(offerMatchesAngle("3-month challenge with a full refund guarantee", null)).toBeNull();
  });
});

describe("distinctiveWords", () => {
  it("drops filler that would make any two phrases look alike", () => {
    const words = distinctiveWords("if your ads don't earn back the fee we refund it");
    expect(words).not.toContain("the");
    expect(words).not.toContain("your");
    expect(words).toContain("refund");
    expect(words).toContain("ads");
  });

  it("ignores punctuation and case so quoting style never decides it", () => {
    expect(distinctiveWords("3-Month CHALLENGE!")).toEqual(distinctiveWords("3 month challenge"));
  });
});
