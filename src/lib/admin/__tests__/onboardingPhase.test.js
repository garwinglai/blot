import { describe, it, expect } from "vitest";
import { describeOnboarding } from "../onboardingPhase";

// The real shape written by a Google signup who skipped Shopify, gave a name,
// answered all three survey questions, confirmed their brand and quit on the
// paywall. Seven steps without the Shopify one, so the paywall is step 7.
const stalledAtPaywall = {
  onboarding_completed: false,
  onboarding_completed_at: null,
  onboarding_state: {
    name: { first: "Ada", last: "Lovelace" },
    survey: {
      adsManagedBy: "me",
      monthlyAdBudget: "under_1k",
      acquisitionSource: "instagram_organic",
      acquisitionSourceOther: null,
    },
    shopify: { skipped: true, connected: false, shopDomain: null },
    websiteUrl: "https://www.homitage.com",
    currentStep: 7,
    businessConfirmed: true,
  },
};

describe("describeOnboarding", () => {
  it("names the paywall as the stopping point for a non-Shopify signup", () => {
    const o = describeOnboarding(stalledAtPaywall);
    expect(o.done).toBe(false);
    expect(o.started).toBe(true);
    expect(o.stepId).toBe("paywall");
    expect(o.label).toBe("Paywall");
    // Seven steps without the Shopify one, and they reached the last.
    expect(o.stepIndex).toBe(7);
    expect(o.totalSteps).toBe(7);
  });

  it("marks every earlier step done and the current one current", () => {
    const { trail } = describeOnboarding(stalledAtPaywall);
    expect(trail.map((s) => s.status)).toEqual([
      "done",
      "done",
      "done",
      "done",
      "done",
      "done",
      "current",
    ]);
  });

  it("resolves survey codes to the labels the user was shown", () => {
    const { survey } = describeOnboarding(stalledAtPaywall);
    // Labels come from surveyOptions.js and are the exact strings the user was
    // shown, so a rename there has to land here too. "Organic: Instagram" is the
    // current wording: the sources are grouped by paid versus organic now, which
    // is the distinction the acquisition mix is read for.
    expect(survey.acquisitionSource).toBe("Organic: Instagram");
    expect(survey.adsManagedBy).toBe("I do");
    expect(survey.monthlyAdBudget).toBe("Under $1,000");
  });

  it("adds the Shopify step only for a connected store", () => {
    const o = describeOnboarding({
      onboarding_state: { currentStep: 2, shopify: { connected: true } },
    });
    expect(o.totalSteps).toBe(8);
    expect(o.label).toBe("Shopify products");
  });

  it("separates a signup who never began from one sitting on step 1", () => {
    expect(describeOnboarding(null).started).toBe(false);
    expect(describeOnboarding(null).label).toBe("Never started");

    const onStepOne = describeOnboarding({
      onboarding_state: { currentStep: 1, websiteUrl: "https://a.com" },
    });
    expect(onStepOne.started).toBe(true);
    expect(onStepOne.label).toBe("Website");
  });

  it("reports a completed account as done everywhere, whatever step it stored", () => {
    const o = describeOnboarding({
      onboarding_completed: true,
      onboarding_state: { currentStep: 3, businessConfirmed: true },
    });
    expect(o.done).toBe(true);
    expect(o.label).toBe("Completed");
    expect(o.trail.every((s) => s.status === "done")).toBe(true);
  });

  it("shifts a position stored before the name step existed", () => {
    // The name step went in at position 2, so a stored step 6 that used to mean
    // the paywall now means the brand review. Two accounts were mid-flight when
    // it shipped; both had already stopped. Documented so the one-step slide is
    // a known consequence rather than a mystery.
    const o = describeOnboarding({
      onboarding_state: { currentStep: 6, businessConfirmed: true },
    });
    expect(o.stepId).toBe("confirm");
    expect(o.totalSteps).toBe(7);
  });

  it("asks for a name at step 2, right after the website", () => {
    const o = describeOnboarding({
      onboarding_state: { currentStep: 2, websiteUrl: "https://a.com" },
    });
    expect(o.stepId).toBe("your-name");
    expect(o.label).toBe("Name");
  });

  it("puts an unreviewed brand back on the review, never past it", () => {
    // Old step numbering could strand someone on the paywall without the brand
    // review that sets special_ad_categories.
    const o = describeOnboarding({
      onboarding_state: { currentStep: 6, businessConfirmed: false },
    });
    expect(o.stepId).toBe("confirm");
  });
});
