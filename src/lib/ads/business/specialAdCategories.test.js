import { describe, it, expect } from "vitest";
import { resolveSpecialAdCategories } from "./specialAdCategories";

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

  it("Gambling → ONLINE_GAMBLING_AND_GAMING", () => {
    expect(resolveSpecialAdCategories({ industry: "Gambling, Lottery & Sweepstakes" })).toEqual(["ONLINE_GAMBLING_AND_GAMING"]);
  });

  it("Finance & Insurance + credit sub-niche → CREDIT", () => {
    expect(resolveSpecialAdCategories({ industry: "Finance & Insurance" }, "credit_products")).toEqual(["CREDIT"]);
  });

  it("Finance & Insurance + insurance-only sub-niche → empty", () => {
    expect(resolveSpecialAdCategories({ industry: "Finance & Insurance" }, "insurance_only")).toEqual([]);
  });

  it("Legal Services + debt-relief sub-niche → CREDIT", () => {
    expect(resolveSpecialAdCategories({ industry: "Legal Services" }, "debt_relief")).toEqual(["CREDIT"]);
  });

  it("Legal Services without sub-niche → empty", () => {
    expect(resolveSpecialAdCategories({ industry: "Legal Services" })).toEqual([]);
  });

  it("Mobile Apps + real-money gambling sub-niche → ONLINE_GAMBLING_AND_GAMING", () => {
    expect(resolveSpecialAdCategories({ industry: "Mobile Apps & Games" }, "real_money_gambling")).toEqual(["ONLINE_GAMBLING_AND_GAMING"]);
  });

  it("Automotive Services + financing sub-niche → CREDIT", () => {
    expect(resolveSpecialAdCategories({ industry: "Automotive Services" }, "financing_terms")).toEqual(["CREDIT"]);
  });

  it("Automotive Services without financing → empty", () => {
    expect(resolveSpecialAdCategories({ industry: "Automotive Services" }, "standard_auto_service")).toEqual([]);
  });

  it("Real Estate base → HOUSING only", () => {
    expect(resolveSpecialAdCategories({ industry: "Real Estate" })).toEqual(["HOUSING"]);
  });

  it("Real Estate + mortgage sub-niche → HOUSING + CREDIT merged", () => {
    expect(resolveSpecialAdCategories({ industry: "Real Estate" }, "mortgage_financing")).toEqual(["HOUSING", "CREDIT"]);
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
