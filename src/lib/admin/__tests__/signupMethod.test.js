import { describe, it, expect } from "vitest";
import { describeSignup, providerLabel } from "../signupMethod";

describe("providerLabel", () => {
  it("gives providers their proper casing", () => {
    expect(providerLabel("google")).toBe("Google");
    expect(providerLabel("email")).toBe("Email");
    expect(providerLabel("github")).toBe("GitHub");
  });

  it("capitalises an unknown provider rather than dropping it", () => {
    expect(providerLabel("linkedin_oidc")).toBe("Linkedin_oidc");
  });

  it("returns null for missing input", () => {
    expect(providerLabel(null)).toBeNull();
    expect(providerLabel("")).toBeNull();
  });
});

describe("describeSignup", () => {
  it("reports a plain Google signup with nothing else linked", () => {
    expect(describeSignup({ provider: "google", providers: ["google"] })).toEqual({
      signedUpWith: "Google",
      alsoLinked: null,
    });
  });

  it("names the original provider and what was linked after", () => {
    // team@blot.dev: signed up by email, linked Google seven minutes later.
    expect(describeSignup({ provider: "email", providers: ["email", "google"] })).toEqual({
      signedUpWith: "Email",
      alsoLinked: "Google",
    });
  });

  it("lists several later links", () => {
    const out = describeSignup({ provider: "email", providers: ["email", "google", "apple"] });
    expect(out.alsoLinked).toBe("Google, Apple");
  });

  it("survives a missing providers array", () => {
    expect(describeSignup({ provider: "google" })).toEqual({
      signedUpWith: "Google",
      alsoLinked: null,
    });
  });

  it("returns nothing when there is no provider at all", () => {
    expect(describeSignup({})).toEqual({ signedUpWith: null, alsoLinked: null });
    expect(describeSignup()).toEqual({ signedUpWith: null, alsoLinked: null });
  });
});
