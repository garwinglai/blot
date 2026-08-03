import { describe, it, expect } from "vitest";
import { surveyColumns } from "../surveyColumns";

describe("surveyColumns", () => {
  it("maps answered questions onto their columns", () => {
    expect(
      surveyColumns({
        acquisitionSource: "instagram_ad",
        acquisitionSourceOther: null,
        adsManagedBy: "agency",
        monthlyAdBudget: "3k_10k",
      })
    ).toEqual({ acquisition_source: "instagram_ad", ads_managed_by: "agency" });
  });

  it("carries the free-text answer when the source is 'other'", () => {
    expect(surveyColumns({ acquisitionSource: "other", acquisitionSourceOther: "a podcast" }))
      .toEqual({ acquisition_source: "other", acquisition_source_other: "a podcast" });
  });

  // The reason the columns exist: a later save must never blank an answer.
  it("omits unanswered questions instead of writing null", () => {
    expect(surveyColumns({ acquisitionSource: null, adsManagedBy: null })).toEqual({});
    expect(surveyColumns({})).toEqual({});
  });

  it("returns nothing for a missing or non-object survey", () => {
    expect(surveyColumns(undefined)).toEqual({});
    expect(surveyColumns(null)).toEqual({});
    expect(surveyColumns("agency")).toEqual({});
  });
});
