import { describe, it, expect } from "vitest";
import { firstProblem, surveyLabel, EMPTY_REQUEST } from "../requestFields";
import { MONTHLY_AD_BUDGETS } from "@/lib/onboarding/surveyOptions";

const GOOD = {
  ...EMPTY_REQUEST,
  name: "Sam Rivera",
  email: "sam@acme.com",
  businessName: "Acme Coffee",
  websiteUrl: "acme.com",
  acquisitionSource: "referral",
  adsManagedBy: "me",
  monthlyAdBudget: "3k_10k",
};

describe("done-for-you request fields", () => {
  it("accepts a complete request, with a bare domain for the website", () => {
    expect(firstProblem(GOOD)).toBeNull();
  });

  // One sentence naming one field, in form order, so the person fixes one thing.
  it("names the first missing field", () => {
    expect(firstProblem({ ...GOOD, name: "" })).toBe("Enter your name.");
    expect(firstProblem({ ...GOOD, email: "sam@" })).toBe("That email address doesn't look right.");
    expect(firstProblem({ ...GOOD, businessName: " " })).toBe("Enter your business name.");
    expect(firstProblem({ ...GOOD, websiteUrl: "not a site" })).toBe("Enter your website, like acme.com.");
    expect(firstProblem(EMPTY_REQUEST)).toBe("Enter your name.");
  });

  // The survey answers land in the same buckets as onboarding, so anything off
  // the onboarding option lists is refused rather than stored as a new bucket.
  it("only takes the onboarding survey's own answers", () => {
    expect(firstProblem({ ...GOOD, acquisitionSource: "billboard" })).toBe("Tell us how you heard about Blot.");
    expect(firstProblem({ ...GOOD, adsManagedBy: "" })).toBe("Tell us who runs your ads today.");
    expect(firstProblem({ ...GOOD, monthlyAdBudget: "a lot" })).toBe("Pick your monthly ad budget.");
  });

  it("refuses a link where a name goes, the usual spam shape", () => {
    expect(firstProblem({ ...GOOD, businessName: "https://spam.example" })).toBe("Enter your business name.");
  });

  it("turns an answer key into the words the person picked", () => {
    expect(surveyLabel(MONTHLY_AD_BUDGETS, "3k_10k")).toBe("$3,000 to $10,000");
    expect(surveyLabel(MONTHLY_AD_BUDGETS, "")).toBe("");
  });
});
