import { describe, it, expect } from "vitest";
import {
  buildAdSetDestinationUpdate, buildAdSetLandingUrlUpdate, buildAddAdSet, buildRemoveAdSet,
} from "../adSetEditTransforms";
import { getAdSets, getAdSetDestination } from "../adSetAccessors";

const flat = (adSets, extra = {}) => ({ ad_sets: adSets, pixel_id: "px1", ...extra });
const v5 = (adSets, extra = {}) => ({ campaigns: [{ ad_sets: adSets }], pixel_id: "px1", ...extra });

// Apply an update partial the way PATCH's deep-merge does (arrays wholesale).
const apply = (plan, partial) => ({ ...plan, ...partial });

describe("buildAdSetDestinationUpdate — changes ONE ad set, leaves the rest", () => {
  it("switches ad set 1 to WEBSITE while ad set 0 stays a form", () => {
    const plan = flat([{ name: "A", conversion_location: "INSTANT_FORM" }, { name: "B", conversion_location: "INSTANT_FORM" }]);
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 1, "WEBSITE", "https://x.com/lp"));
    expect(getAdSetDestination(next, getAdSets(next)[0])).toBe("INSTANT_FORM");
    expect(getAdSetDestination(next, getAdSets(next)[1])).toBe("WEBSITE");
    expect(getAdSets(next)[1].landing_url).toBe("https://x.com/lp");
    expect(getAdSets(next)[1].promoted_object).toEqual({
      pixel_id: "px1", custom_event_type: "LEAD", page_id: null, application_id: null, object_store_url: null,
    });
  });

  it("does NOT touch the plan-level lead_conversion_location (per-ad-set wins)", () => {
    const plan = flat([{ name: "A" }, { name: "B" }], { lead_conversion_location: "INSTANT_FORM" });
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 0, "WEBSITE"));
    expect(next.lead_conversion_location).toBe("INSTANT_FORM");
  });

  it("works in the v5 campaigns[] shape", () => {
    const plan = v5([{ name: "A" }, { name: "B" }]);
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 0, "WEBSITE"));
    expect(next.campaigns[0].ad_sets[0].conversion_location).toBe("WEBSITE");
    expect(next.campaigns[0].ad_sets[1].conversion_location).toBeUndefined();
  });

  it("switching to INSTANT_FORM sets the page promoted object", () => {
    const plan = flat([{ name: "A", promoted_object: { pixel_id: "px1" }, page_id: "pg9" }]);
    const next = apply(plan, buildAdSetDestinationUpdate(plan, 0, "INSTANT_FORM"));
    expect(getAdSets(next)[0].destination_type).toBe("ON_AD");
    expect(getAdSets(next)[0].optimization_goal).toBe("LEAD_GENERATION");
  });
});

describe("buildAdSetLandingUrlUpdate", () => {
  it("sets one ad set's landing url", () => {
    const plan = flat([{ name: "A" }, { name: "B" }]);
    const next = apply(plan, buildAdSetLandingUrlUpdate(plan, 1, "https://x.com/lp"));
    expect(getAdSets(next)[1].landing_url).toBe("https://x.com/lp");
    expect(getAdSets(next)[0].landing_url).toBeUndefined();
  });
});

describe("buildAddAdSet / buildRemoveAdSet — with even budget re-split", () => {
  it("adds a fresh ad set and re-splits budget to 50/50", () => {
    const plan = flat([{ name: "A", budget_split_pct: 100, ad_set_id_local: "local_a" }]);
    const next = apply(plan, buildAddAdSet(plan));
    const sets = getAdSets(next);
    expect(sets).toHaveLength(2);
    expect(sets[0].budget_split_pct).toBe(50);
    expect(sets[1].budget_split_pct).toBe(50);
    expect(sets[1].lead_form_id).toBeNull();
    expect(sets[1].ad_set_id_local).toBe("local_adset_2");
  });

  it("re-split remainder goes to the first ad set (3 → 34/33/33)", () => {
    const plan = flat([{ name: "A" }, { name: "B" }]);
    const withThree = apply(plan, buildAddAdSet(plan));
    const pcts = getAdSets(withThree).map((a) => a.budget_split_pct);
    expect(pcts).toEqual([34, 33, 33]);
  });

  it("removes an ad set and re-splits", () => {
    const plan = flat([{ name: "A" }, { name: "B" }, { name: "C" }]);
    const next = apply(plan, buildRemoveAdSet(plan, 1));
    const sets = getAdSets(next);
    expect(sets.map((s) => s.name)).toEqual(["A", "C"]);
    expect(sets.every((s) => s.budget_split_pct === 50)).toBe(true);
  });

  it("refuses to remove the last ad set", () => {
    const plan = flat([{ name: "A" }]);
    expect(buildRemoveAdSet(plan, 0)).toEqual({});
  });
});
