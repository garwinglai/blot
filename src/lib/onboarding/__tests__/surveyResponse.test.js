import { describe, it, expect } from "vitest";
import { surveyResponseRow } from "../surveyResponse";

describe("surveyResponseRow", () => {
  it("maps all three answers, including the budget that has no profile column", () => {
    expect(
      surveyResponseRow({
        acquisitionSource: "instagram_ad",
        acquisitionSourceOther: null,
        adsManagedBy: "agency",
        monthlyAdBudget: "3k_10k",
      })
    ).toEqual({
      acquisition_source: "instagram_ad",
      acquisition_source_other: null,
      ads_managed_by: "agency",
      monthly_ad_budget: "3k_10k",
    });
  });

  it("carries the free text when the source is 'other'", () => {
    expect(surveyResponseRow({ acquisitionSource: "other", acquisitionSourceOther: "a podcast" }))
      .toEqual({ acquisition_source: "other", acquisition_source_other: "a podcast" });
  });

  // Answering 'other' then changing your mind must not leave the old text behind.
  it("clears stale free text when the source is no longer 'other'", () => {
    expect(surveyResponseRow({ acquisitionSource: "x", acquisitionSourceOther: "a podcast" }))
      .toEqual({ acquisition_source: "x", acquisition_source_other: null });
  });

  // The reason the row is partial: PostgREST only updates the columns it is
  // sent, so an unanswered question must be absent, not null.
  it("omits unanswered questions", () => {
    expect(surveyResponseRow({ adsManagedBy: "me" })).toEqual({ ads_managed_by: "me" });
    expect(surveyResponseRow({ acquisitionSource: null, monthlyAdBudget: "under_1k" }))
      .toEqual({ monthly_ad_budget: "under_1k" });
  });

  // Null tells the route to skip the write — it fires on every onboarding step,
  // and most of them carry no survey at all.
  it("returns null when there is nothing to record", () => {
    expect(surveyResponseRow({})).toBeNull();
    expect(surveyResponseRow({ acquisitionSource: null, adsManagedBy: null })).toBeNull();
    expect(surveyResponseRow(undefined)).toBeNull();
    expect(surveyResponseRow(null)).toBeNull();
    expect(surveyResponseRow("agency")).toBeNull();
  });
});
