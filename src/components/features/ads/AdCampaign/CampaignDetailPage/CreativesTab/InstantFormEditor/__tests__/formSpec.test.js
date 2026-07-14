import { describe, it, expect } from "vitest";
import { hydrateSpec, isPrivacyValid, contactLabel } from "../formSpec";

describe("hydrateSpec", () => {
  it("fills an empty/null spec with prefilled starters, privacy left blank", () => {
    const s = hydrateSpec(null);
    expect(s.standardFields).toEqual(["full_name", "email"]);
    expect(s.customQuestions).toEqual([]);
    expect(s.privacyPolicyUrl).toBe(""); // the one thing we can't invent
    expect(s.headline).toBeTruthy();
    expect(s.thankYouTitle).toBeTruthy();
    expect(s.thankYouBody).toBeTruthy();
  });

  it("respects a field the user intentionally cleared to empty", () => {
    const s = hydrateSpec({ headline: "" });
    expect(s.headline).toBe("");
  });

  it("preserves a saved spec's fields and questions", () => {
    const s = hydrateSpec({
      privacyPolicyUrl: "https://x.com/privacy",
      standardFields: ["email", "phone"],
      customQuestions: [{ label: "Budget?" }],
      headline: "Get a quote",
    });
    expect(s.standardFields).toEqual(["email", "phone"]);
    expect(s.customQuestions).toEqual([{ label: "Budget?" }]);
    expect(s.headline).toBe("Get a quote");
  });

  it("falls back to defaults when standardFields is an empty array", () => {
    expect(hydrateSpec({ standardFields: [] }).standardFields).toEqual(["full_name", "email"]);
  });
});

describe("isPrivacyValid", () => {
  it("accepts http/https URLs", () => {
    expect(isPrivacyValid({ privacyPolicyUrl: "https://x.com/privacy" })).toBe(true);
    expect(isPrivacyValid({ privacyPolicyUrl: "http://x.com/p" })).toBe(true);
  });

  it("rejects blank or non-URL values", () => {
    expect(isPrivacyValid({ privacyPolicyUrl: "" })).toBe(false);
    expect(isPrivacyValid({ privacyPolicyUrl: "  " })).toBe(false);
    expect(isPrivacyValid({ privacyPolicyUrl: "privacy" })).toBe(false);
    expect(isPrivacyValid(null)).toBe(false);
  });
});

describe("contactLabel", () => {
  it("maps known field keys to human labels", () => {
    expect(contactLabel("full_name")).toBe("Full name");
    expect(contactLabel("email")).toBe("Email");
    expect(contactLabel("phone")).toBe("Phone number");
  });
  it("returns the raw key for unknown fields", () => {
    expect(contactLabel("weird_field")).toBe("weird_field");
  });
});
