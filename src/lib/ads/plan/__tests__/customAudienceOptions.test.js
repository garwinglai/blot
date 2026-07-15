import { describe, it, expect } from "vitest";
import { flattenCustomAudienceOptions, customAudiencesSummary } from "../customAudienceOptions";

describe("flattenCustomAudienceOptions", () => {
  it("expands each list into its uploaded Meta audiences, skipping null ids", () => {
    const opts = flattenCustomAudienceOptions([
      { name: "Buyers", past_customers_audience_id: "pc1", lookalike_audience_id: "lal1", value_based_audience_id: null },
      { name: "Pending", past_customers_audience_id: null, lookalike_audience_id: null },
    ]);
    expect(opts).toEqual([
      { id: "pc1", label: "Buyers · customers", listName: "Buyers", kind: "customers" },
      { id: "lal1", label: "Buyers · lookalike", listName: "Buyers", kind: "lookalike" },
    ]);
  });

  it("dedups by id across lists and tolerates junk input", () => {
    const opts = flattenCustomAudienceOptions([
      { name: "A", past_customers_audience_id: "same" },
      { name: "B", past_customers_audience_id: "same" },
    ]);
    expect(opts).toHaveLength(1);
    expect(flattenCustomAudienceOptions(null)).toEqual([]);
  });
});

describe("customAudiencesSummary", () => {
  it("counts targeted + excluded, or None", () => {
    expect(customAudiencesSummary({ targeting: {} })).toBe("None");
    expect(customAudiencesSummary({ targeting: { custom_audiences: [{ id: "a" }] } })).toBe("1 targeted");
    expect(customAudiencesSummary({
      targeting: { custom_audiences: [{ id: "a" }], excluded_custom_audiences: [{ id: "b" }, { id: "c" }] },
    })).toBe("1 targeted · 2 excluded");
  });
});
