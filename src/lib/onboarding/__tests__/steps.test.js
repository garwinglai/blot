import { describe, it, expect } from "vitest";
import { PAYWALL_STEP, SURVEY_STEPS, buildSteps, resolveStep } from "../steps";

/**
 * ⚠️ TWO POPULATIONS WALK THIS FLOW NOW, AND THEY MUST NOT COLLIDE.
 *
 * A CLAIMED account came through /start: it already has a website, a survey and
 * a confirmed business, so re-asking any of that is the "did it lose my work"
 * moment the whole onboarding-first project exists to avoid.
 *
 * A DIRECT signup has none of it. They can still get here — a stale link, a
 * bookmark, or the deliberate fallback in LeadFlow when the lead store is
 * unavailable — and for them these steps are the ONLY place the website and the
 * survey are ever asked. Deleting them would drop an account into the product
 * with no site on file.
 */

/**
 * ⚠️ `claimedFromLead` IS WHAT MAKES THIS A CLAIMED ACCOUNT, not the presence of
 * the answers. The old website step also writes `websiteUrl`, so keying the
 * skipping off that field alone would pull the step out from under every account
 * already mid-onboarding and slide their stored currentStep one place along.
 */
const claimed = {
  claimedFromLead: true,
  websiteUrl: "https://acme.com",
  businessConfirmed: true,
  survey: { acquisitionSource: "x", adsManagedBy: "me", monthlyAdBudget: "1k_3k" },
};

describe("a direct signup, with nothing on file", () => {
  it("walks the whole original flow", () => {
    expect(buildSteps({})).toEqual([
      "website-url",
      "your-name",
      ...SURVEY_STEPS,
      "confirm",
      PAYWALL_STEP,
    ]);
  });

  it("adds the Shopify step only for a connected store", () => {
    const steps = buildSteps({ shopify: { connected: true } });
    expect(steps).toContain("shopify-products");
    expect(steps.indexOf("shopify-products")).toBe(steps.indexOf("website-url") + 1);
  });
});

describe("an account claimed from /start", () => {
  it("skips straight to the name and the paywall", () => {
    expect(buildSteps(claimed)).toEqual(["your-name", PAYWALL_STEP]);
  });

  it("never re-asks for the website", () => {
    expect(buildSteps(claimed)).not.toContain("website-url");
  });

  /**
   * They confirmed the business on the "is this your website" card, and again on
   * the industry gate. A third time reads as the product not paying attention.
   */
  it("never re-asks them to confirm the business", () => {
    expect(buildSteps(claimed)).not.toContain("confirm");
  });
});

describe("a half-finished /start session", () => {
  it("asks only the survey questions still unanswered", () => {
    const partial = {
      claimedFromLead: true,
      websiteUrl: "https://acme.com",
      businessConfirmed: true,
      survey: { adsManagedBy: "agency" },
    };
    const steps = buildSteps(partial);
    expect(steps).not.toContain("survey-manager");
    expect(steps).toContain("survey-source");
    expect(steps).toContain("survey-budget");
  });

  it("still reviews the business when they never confirmed it", () => {
    expect(buildSteps({ websiteUrl: "https://acme.com" })).toContain("confirm");
  });

  /**
   * ⚠️ THE REGRESSION THIS BLOCK EXISTS FOR. An earlier version skipped
   * `website-url` whenever `websiteUrl` was set — but the OLD website step sets
   * exactly that field when answered, so every account already mid-onboarding
   * would have lost a step from under it and their stored currentStep would have
   * pointed one place further along. Someone on the name step would have come
   * back to the survey.
   */
  it("leaves a pre-existing account's flow completely untouched", () => {
    const midFlight = {
      currentStep: 2,
      websiteUrl: "https://a.com",
      survey: { adsManagedBy: "me", monthlyAdBudget: "1k_3k", acquisitionSource: "x" },
      businessConfirmed: true,
    };
    // No claimedFromLead: every original step is still there, in order.
    expect(buildSteps(midFlight)).toEqual([
      "website-url",
      "your-name",
      ...SURVEY_STEPS,
      "confirm",
      PAYWALL_STEP,
    ]);
    // ...so their stored step still means what it meant when it was written.
    expect(resolveStep(midFlight).currentStepId).toBe("your-name");
  });
});

describe("resolveStep", () => {
  it("puts an unconfirmed user back on the review rather than the paywall", () => {
    // Finishing at the paywall writes a brand nobody reviewed, and the industry
    // it carries drives Meta's special_ad_categories.
    const state = { currentStep: 99 };
    const { steps, currentStepId } = resolveStep(state);
    expect(currentStepId).toBe("confirm");
    expect(steps).toContain("confirm");
  });

  /**
   * ⚠️ THE REGRESSION THIS TEST EXISTS FOR. The guard above used
   * `steps.indexOf("confirm") + 1` unconditionally. For a claimed account
   * `confirm` is not in the list at all, indexOf returns -1, and every stored
   * step got dragged back to index 0 — landing on `steps[-1]`, which is
   * undefined, and rendering an onboarding screen with nothing on it.
   */
  it("does not collapse to nothing when confirm was skipped", () => {
    const { currentStepId, steps } = resolveStep({ ...claimed, currentStep: 2 });
    expect(currentStepId).toBe(PAYWALL_STEP);
    expect(steps).not.toContain("confirm");
  });

  it("clamps a stored step past the end of a shortened list", () => {
    const { currentStepId } = resolveStep({ ...claimed, currentStep: 99 });
    expect(currentStepId).toBe(PAYWALL_STEP);
  });

  it("always resolves to a real step", () => {
    for (const state of [{}, claimed, { currentStep: 0 }, { currentStep: -5 }, null]) {
      const { steps, currentStepId } = resolveStep(state);
      expect(steps, JSON.stringify(state)).toContain(currentStepId);
    }
  });
});
