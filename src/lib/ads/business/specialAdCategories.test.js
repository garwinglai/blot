import { describe, it, expect } from "vitest";
import { resolveSpecialAdCategories, normalizeSpecialAdCategories } from "./specialAdCategories";

describe("resolveSpecialAdCategories", () => {
  it("Real Estate → HOUSING (industry-level auto-declaration)", () => {
    expect(resolveSpecialAdCategories({ industry: "Real Estate" })).toEqual(["HOUSING"]);
  });

  it("Employment & Recruiting → EMPLOYMENT", () => {
    expect(resolveSpecialAdCategories({ industry: "Employment & Recruiting" })).toEqual(["EMPLOYMENT"]);
  });

  it("Political, Advocacy & Issues → ISSUES_ELECTIONS_POLITICS", () => {
    expect(resolveSpecialAdCategories({ industry: "Political, Advocacy & Issues" })).toEqual(["ISSUES_ELECTIONS_POLITICS"]);
  });

  // Meta has no gambling category; it needs Meta's written permission instead.
  it("Gambling → no category", () => {
    expect(resolveSpecialAdCategories({ industry: "Gambling, Lottery & Sweepstakes" })).toEqual([]);
  });

  it("Finance & Insurance + credit sub-niche → CREDIT", () => {
    expect(resolveSpecialAdCategories({ industry: "Finance & Insurance" }, "credit_products")).toEqual(["FINANCIAL_PRODUCTS_SERVICES"]);
  });

  // Financial Products and Services covers insurance since 2025-01-14.
  it("Finance & Insurance, insurance included → FINANCIAL_PRODUCTS_SERVICES", () => {
    expect(resolveSpecialAdCategories({ industry: "Finance & Insurance" }, "insurance_only")).toEqual(["FINANCIAL_PRODUCTS_SERVICES"]);
  });

  it("Legal Services + debt-relief sub-niche → CREDIT", () => {
    expect(resolveSpecialAdCategories({ industry: "Legal Services" }, "debt_relief")).toEqual(["FINANCIAL_PRODUCTS_SERVICES"]);
  });

  it("Legal Services without sub-niche → empty", () => {
    expect(resolveSpecialAdCategories({ industry: "Legal Services" })).toEqual([]);
  });

  it("Mobile Apps + real-money gambling sub-niche → no category", () => {
    expect(resolveSpecialAdCategories({ industry: "Mobile Apps & Games" }, "real_money_gambling")).toEqual([]);
  });

  it("Automotive Services + financing sub-niche → CREDIT", () => {
    expect(resolveSpecialAdCategories({ industry: "Automotive Services" }, "financing_terms")).toEqual(["FINANCIAL_PRODUCTS_SERVICES"]);
  });

  it("Automotive Services without financing → empty", () => {
    expect(resolveSpecialAdCategories({ industry: "Automotive Services" }, "standard_auto_service")).toEqual([]);
  });

  it("Real Estate base → HOUSING only", () => {
    expect(resolveSpecialAdCategories({ industry: "Real Estate" })).toEqual(["HOUSING"]);
  });

  it("Real Estate + mortgage sub-niche → HOUSING + CREDIT merged", () => {
    expect(resolveSpecialAdCategories({ industry: "Real Estate" }, "mortgage_financing")).toEqual(["HOUSING", "FINANCIAL_PRODUCTS_SERVICES"]);
  });

  it("Real Estate + listing-only sub-niche → HOUSING only", () => {
    expect(resolveSpecialAdCategories({ industry: "Real Estate" }, "listing_only")).toEqual(["HOUSING"]);
  });

  it("Nonprofit + issue-advocacy sub-niche → ISSUES_ELECTIONS_POLITICS", () => {
    expect(resolveSpecialAdCategories({ industry: "Nonprofit & Charity" }, "issue_advocacy")).toEqual(["ISSUES_ELECTIONS_POLITICS"]);
  });

  it("Nonprofit + fundraising-only sub-niche → empty", () => {
    expect(resolveSpecialAdCategories({ industry: "Nonprofit & Charity" }, "fundraising_only")).toEqual([]);
  });

  it("Health & Wellness has no sub-niche (dead UX removed)", () => {
    // Passing any sub-niche id to Health & Wellness should just return [] —
    // industries with subNiche=null ignore the sub-niche arg entirely.
    expect(resolveSpecialAdCategories({ industry: "Health & Wellness" }, "supplements_weight_loss")).toEqual([]);
    expect(resolveSpecialAdCategories({ industry: "Health & Wellness" })).toEqual([]);
  });

  it("Retail & E-commerce → empty (no restrictions)", () => {
    expect(resolveSpecialAdCategories({ industry: "Retail & E-commerce (Other)" })).toEqual([]);
  });

  it("null/undefined brandKit → empty", () => {
    expect(resolveSpecialAdCategories(null)).toEqual([]);
    expect(resolveSpecialAdCategories({})).toEqual([]);
  });

  it("legacy label aliases still resolve (Automotive → services)", () => {
    // Old picker wrote "Automotive" — no category for services, empty is correct
    expect(resolveSpecialAdCategories({ industry: "Automotive" })).toEqual([]);
  });
});

describe("normalizeSpecialAdCategories", () => {
  // One bad value fails the whole campaign create, and old plans carry both.
  it("turns the retired CREDIT into FINANCIAL_PRODUCTS_SERVICES and drops what Meta never took", () => {
    expect(normalizeSpecialAdCategories(["HOUSING", "CREDIT", "ONLINE_GAMBLING_AND_GAMING"])).toEqual(["HOUSING", "FINANCIAL_PRODUCTS_SERVICES"]);
    expect(normalizeSpecialAdCategories(null)).toEqual([]);
  });
});
