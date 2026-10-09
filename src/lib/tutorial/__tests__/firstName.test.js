import { describe, it, expect } from "vitest";
import { firstNameOf } from "../firstName";

describe("the tutorial greets the person, not the business", () => {
  it("prefers the saved first name", () => {
    expect(firstNameOf({ user_metadata: { given_name: "Sam" } }, { f_name: "Garwing" })).toBe("Garwing");
  });

  it("falls back to the name Google gave at sign-in", () => {
    expect(firstNameOf({ user_metadata: { given_name: "Garwing", full_name: "Garwing Lai" } }, {})).toBe("Garwing");
    expect(firstNameOf({ user_metadata: { full_name: "Garwing Lai" } }, { f_name: null })).toBe("Garwing");
    expect(firstNameOf({ user_metadata: { name: "Garwing Lai" } }, null)).toBe("Garwing");
  });

  it("returns null for an email signup, so the caller uses the business name", () => {
    expect(firstNameOf({ user_metadata: {} }, { f_name: "" })).toBeNull();
    expect(firstNameOf({ user_metadata: { name: "owner@shop.com" } }, {})).toBeNull();
  });
});
