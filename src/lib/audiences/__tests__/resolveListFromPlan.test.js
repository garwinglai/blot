import { describe, it, expect } from "vitest";
import { resolveListFromPlan } from "../resolveListFromPlan";

const listA = {
  id: "list-a",
  name: "Past customers",
  past_customers_audience_id: "ca_past_a",
  value_based_audience_id: "ca_vb_a",
  lookalike_audience_id: "ca_lal_a",
};
const listB = {
  id: "list-b",
  name: "Other list",
  past_customers_audience_id: "ca_past_b",
  value_based_audience_id: null,
  lookalike_audience_id: null,
};

function planWith({ customAudIds = [], excludedAudIds = [] } = {}) {
  return {
    campaigns: [
      {
        ad_sets: [
          {
            targeting: {
              custom_audiences: customAudIds.map((id) => ({ id })),
              excluded_custom_audiences: excludedAudIds.map((id) => ({ id })),
            },
          },
        ],
      },
    ],
  };
}

describe("resolveListFromPlan", () => {
  it("returns null for cold-prospecting plans (no audience refs)", () => {
    const plan = planWith();
    expect(resolveListFromPlan(plan, [listA, listB])).toBeNull();
  });

  it("resolves a list referenced in custom_audiences with role=retention", () => {
    const plan = planWith({ customAudIds: ["ca_past_a"] });
    const result = resolveListFromPlan(plan, [listA, listB]);
    expect(result).toEqual({ list: listA, role: "retention" });
  });

  it("resolves a list referenced only in excluded_custom_audiences with role=exclusion_only", () => {
    const plan = planWith({ excludedAudIds: ["ca_past_b"] });
    const result = resolveListFromPlan(plan, [listA, listB]);
    expect(result).toEqual({ list: listB, role: "exclusion_only" });
  });

  it("prefers retention over exclusion when the same list appears in both", () => {
    const plan = planWith({
      customAudIds: ["ca_past_a"],
      excludedAudIds: ["ca_past_a"],
    });
    const result = resolveListFromPlan(plan, [listA, listB]);
    expect(result).toEqual({ list: listA, role: "retention" });
  });

  it("matches against value_based_audience_id and lookalike_audience_id, not just past_customers", () => {
    const plan = planWith({ customAudIds: ["ca_vb_a"] });
    expect(resolveListFromPlan(plan, [listA])).toEqual({ list: listA, role: "retention" });

    const planLal = planWith({ excludedAudIds: ["ca_lal_a"] });
    expect(resolveListFromPlan(planLal, [listA])).toEqual({ list: listA, role: "exclusion_only" });
  });

  it("returns null when the plan references a Meta audience id with no matching customer_list", () => {
    const plan = planWith({ customAudIds: ["ca_orphaned"], excludedAudIds: ["ca_also_orphaned"] });
    expect(resolveListFromPlan(plan, [listA, listB])).toBeNull();
  });

  it("returns null when customer_lists is empty", () => {
    const plan = planWith({ customAudIds: ["ca_past_a"] });
    expect(resolveListFromPlan(plan, [])).toBeNull();
  });

  it("returns null when planData is null", () => {
    expect(resolveListFromPlan(null, [listA])).toBeNull();
  });

  it("handles legacy plan_data with flat ad_sets (no campaigns wrapper)", () => {
    const plan = {
      ad_sets: [
        { targeting: { custom_audiences: [{ id: "ca_past_a" }] } },
      ],
    };
    expect(resolveListFromPlan(plan, [listA])).toEqual({ list: listA, role: "retention" });
  });
});
