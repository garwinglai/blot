import { describe, it, expect } from "vitest";
import { resolveSpecialAdCategories } from "./specialAdCategories";

describe("resolveSpecialAdCategories", () => {
  it("real_estate → HOUSING", () => {
    expect(resolveSpecialAdCategories({ industry: "real_estate" })).toEqual(["HOUSING"]);
  });

  it("mortgage → HOUSING + CREDIT", () => {
    expect(resolveSpecialAdCategories({ industry: "mortgage" })).toEqual(["HOUSING", "CREDIT"]);
  });

  it("lending → CREDIT", () => {
    expect(resolveSpecialAdCategories({ industry: "lending" })).toEqual(["CREDIT"]);
  });

  it("staffing → EMPLOYMENT", () => {
    expect(resolveSpecialAdCategories({ industry: "staffing" })).toEqual(["EMPLOYMENT"]);
  });

  it("ecommerce → empty (no restrictions)", () => {
    expect(resolveSpecialAdCategories({ industry: "ecommerce" })).toEqual([]);
  });

  it("null/undefined → empty", () => {
    expect(resolveSpecialAdCategories(null)).toEqual([]);
    expect(resolveSpecialAdCategories({})).toEqual([]);
  });

  it("case insensitive with spaces", () => {
    expect(resolveSpecialAdCategories({ industry: "Real Estate" })).toEqual(["HOUSING"]);
  });
});
