import { describe, it, expect } from "vitest";
import { hydrateSpec, isPrivacyValid, contactLabel, diffSpec } from "../formSpec";

describe("hydrateSpec", () => {
  it("fills an empty/null spec with thank-you starters; intro + privacy left blank", () => {
    const s = hydrateSpec(null);
    expect(s.standardFields).toEqual(["full_name", "email"]);
    expect(s.customQuestions).toEqual([]);
    expect(s.privacyPolicyUrl).toBe(""); // the one thing we can't invent
    // Intro screen is opt-in — both blank so no half-filled (invalid) context card.
    expect(s.headline).toBe("");
    expect(s.description).toBe("");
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

describe("diffSpec", () => {
  it("returns only the fields that changed", () => {
    const base = { headline: "Get in touch", standardFields: ["full_name", "email"] };
    const next = { ...base, privacyPolicyUrl: "https://x.com/privacy" };
    expect(diffSpec(base, next)).toEqual({ privacyPolicyUrl: "https://x.com/privacy" });
  });

  it("is empty when nothing changed (both hydrate to the same defaults)", () => {
    expect(diffSpec({}, {})).toEqual({});
    expect(diffSpec(null, undefined)).toEqual({});
  });

  it("captures a changed field array and a changed headline together", () => {
    const base = hydrateSpec({ privacyPolicyUrl: "https://x.com/p" });
    const next = { ...base, standardFields: ["full_name", "email", "phone"], headline: "New" };
    expect(diffSpec(base, next)).toEqual({
      standardFields: ["full_name", "email", "phone"],
      headline: "New",
    });
  });

  it("does not flag a field left at its default as a change", () => {
    // baseline null → defaults; user only added privacy → fields stay default
    const next = hydrateSpec({ privacyPolicyUrl: "https://x.com/privacy" });
    expect(diffSpec(null, next)).toEqual({ privacyPolicyUrl: "https://x.com/privacy" });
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
