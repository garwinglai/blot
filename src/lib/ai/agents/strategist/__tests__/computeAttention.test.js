import { describe, it, expect } from "vitest";
import { computeAttention } from "../computeAttention";

function makeDraft(overrides = {}) {
  return {
    user_inputs: { objective_choice: "OUTCOME_SALES" },
    blot_decisions: {
      decision_context: {
        recommendation: {
          primary_path: {},
          upgrade_paths: [],
          restraint_reasons: [],
        },
      },
      proposed_plan_meta: {},
      ...overrides.blot_decisions,
    },
    ...overrides,
  };
}

function makeCtx(overrides = {}) {
  return {
    meta: {
      ad_account_id: "act_123",
      pixel_id: "pix_1",
    },
    ...overrides,
  };
}

describe("computeAttention", () => {
  it("returns empty arrays when no issues", () => {
    const out = computeAttention({ workingDraft: makeDraft(), contextSnapshot: makeCtx() });
    expect(out.blockers).toEqual([]);
    expect(out.warnings).toEqual([]);
    expect(out.validation_failures).toEqual([]);
    expect(out.upgrade_paths).toEqual([]);
    expect(out.restraint_reasons).toEqual([]);
    expect(out.has_blockers).toBe(false);
  });

  it("blocks when SALES objective has no pixel connected", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        user_inputs: { objective_choice: "OUTCOME_SALES" },
      }),
      contextSnapshot: makeCtx({ meta: { ad_account_id: "act_123" } }),
    });
    const types = out.blockers.map((b) => b.type);
    expect(types).toContain("missing_pixel_for_sales");
    expect(out.has_blockers).toBe(true);
  });

  it("does not block SALES when pixel comes from user_inputs", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        user_inputs: { objective_choice: "OUTCOME_SALES", pixel_id_choice: "pix_xyz" },
      }),
      contextSnapshot: makeCtx({ meta: { ad_account_id: "act_123" } }),
    });
    const types = out.blockers.map((b) => b.type);
    expect(types).not.toContain("missing_pixel_for_sales");
  });

  it("blocks when Meta ad account is not connected", () => {
    const out = computeAttention({
      workingDraft: makeDraft(),
      contextSnapshot: { meta: {} },
    });
    const types = out.blockers.map((b) => b.type);
    expect(types).toContain("no_meta_connection");
    expect(out.has_blockers).toBe(true);
  });

  it("blocks when proposed_plan_meta.source is no_viable_path", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        blot_decisions: {
          proposed_plan_meta: { source: "no_viable_path" },
        },
      }),
      contextSnapshot: makeCtx(),
    });
    const types = out.blockers.map((b) => b.type);
    expect(types).toContain("no_viable_plan");
  });

  it("surfaces sanity_errors as validation_failures", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        blot_decisions: {
          proposed_plan_meta: {
            sanity_errors: [
              { message: "ASC requires catalog", path: "campaigns[0].delivery_type", severity: "error" },
            ],
          },
        },
      }),
      contextSnapshot: makeCtx(),
    });
    expect(out.validation_failures).toHaveLength(1);
    expect(out.validation_failures[0].detail).toBe("ASC requires catalog");
    expect(out.validation_failures[0].path).toBe("campaigns[0].delivery_type");
  });

  it("lifts existing soft_warnings into warnings array", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        blot_decisions: {
          soft_warnings: [
            { source: "audience_too_small", severity: "warn", message: "Custom audience match too small", recommendation: "Upload more emails" },
          ],
        },
      }),
      contextSnapshot: makeCtx(),
    });
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0].title).toBe("Custom audience match too small");
    expect(out.warnings[0].detail).toBe("Upload more emails");
  });

  it("adds not_profitable_at_target warning when projected CPA exceeds break-even", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        blot_decisions: {
          decision_context: {
            recommendation: {
              primary_path: {
                profitable_at_target: false,
                expected_outcome: { projected_cpa_cents: 9000 },
                break_even_cpa_cents: 5000,
              },
            },
          },
        },
      }),
      contextSnapshot: makeCtx(),
    });
    const w = out.warnings.find((x) => x.type === "not_profitable_at_target");
    expect(w).toBeDefined();
    expect(w.severity).toBe("critical");
  });

  it("adds pixel_volume_low warning when pixel_optimization_options has no recommended_event", () => {
    const out = computeAttention({
      workingDraft: makeDraft(),
      contextSnapshot: makeCtx({
        meta: {
          ad_account_id: "act_123",
          pixel_id: "pix_1",
          pixel_optimization_options: {
            recommended_event: null,
            recommended_reason: "All events below threshold",
          },
        },
      }),
    });
    const w = out.warnings.find((x) => x.type === "pixel_volume_low");
    expect(w).toBeDefined();
    expect(w.detail).toBe("All events below threshold");
  });

  it("adds exclusion_auto_injected warning when injection flag is true", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        blot_decisions: {
          proposed_plan_meta: { exclusion_auto_injected: true },
        },
      }),
      contextSnapshot: makeCtx(),
    });
    const w = out.warnings.find((x) => x.type === "exclusion_auto_injected");
    expect(w).toBeDefined();
  });

  it("adds fallback_plan_used warning when source is minimal_safe_fallback", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        blot_decisions: {
          proposed_plan_meta: { source: "minimal_safe_fallback" },
        },
      }),
      contextSnapshot: makeCtx(),
    });
    const w = out.warnings.find((x) => x.type === "fallback_plan_used");
    expect(w).toBeDefined();
  });

  it("lifts upgrade_paths and restraint_reasons from decision_context.recommendation", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        blot_decisions: {
          decision_context: {
            recommendation: {
              primary_path: {},
              upgrade_paths: [{ change: "Increase budget", unlocks: "PURCHASE optimization" }],
              restraint_reasons: [{ not_doing: "PURCHASE", reason: "0 events" }],
            },
          },
        },
      }),
      contextSnapshot: makeCtx(),
    });
    expect(out.upgrade_paths).toHaveLength(1);
    expect(out.upgrade_paths[0].change).toBe("Increase budget");
    expect(out.restraint_reasons).toHaveLength(1);
    expect(out.restraint_reasons[0].not_doing).toBe("PURCHASE");
  });

  it("handles null/undefined inputs without throwing", () => {
    const out1 = computeAttention({ workingDraft: null, contextSnapshot: null });
    expect(out1.blockers).toBeDefined();
    expect(out1.has_blockers).toBe(true); // no_meta_connection + missing_pixel_for_sales
    const out2 = computeAttention({ workingDraft: {}, contextSnapshot: {} });
    expect(out2.blockers).toBeDefined();
  });

  it("has_blockers true when validation_failure has severity blocker", () => {
    const out = computeAttention({
      workingDraft: makeDraft({
        blot_decisions: {
          proposed_plan_meta: {
            sanity_errors: [{ message: "hard", severity: "blocker", path: "x" }],
          },
        },
      }),
      contextSnapshot: makeCtx(),
    });
    expect(out.has_blockers).toBe(true);
  });
});
