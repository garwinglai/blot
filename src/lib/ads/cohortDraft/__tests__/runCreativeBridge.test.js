import { describe, it, expect, vi, beforeEach } from "vitest";

// persistBridge is exercised by its own tests; here we mock it to isolate the
// gate logic + return shape of runCreativeBridge.
vi.mock("../bridgeToExperiments", () => ({
  persistBridge: vi.fn(),
}));
// deriveStatus is pure; use the real one so "complete" semantics match prod.

import { runCreativeBridge } from "../runCreativeBridge";
import { persistBridge } from "../bridgeToExperiments";

// A cohort creative that deriveStatus() treats as complete needs the 5 required
// fields. We stub deriveStatus indirectly by shaping a realistic complete row;
// to avoid coupling to the exact field set, mock cohortDraftShape.deriveStatus.
vi.mock("../cohortDraftShape", async (orig) => {
  const actual = await orig();
  return { ...actual, deriveStatus: (c) => c.__status || "incomplete" };
});

/** Build a mock supabase whose cohort query resolves to `creatives`. */
function mockSupabase(creatives) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: creatives == null ? null : { creatives } }),
          }),
        }),
      }),
    }),
  };
}

describe("runCreativeBridge", () => {
  beforeEach(() => vi.clearAllMocks());

  it("422s when no creatives are drafted", async () => {
    const res = await runCreativeBridge({ supabase: mockSupabase([]), userId: "u", planId: "p" });
    expect(res.ok).toBe(false);
    expect(res.httpStatus).toBe(422);
    expect(persistBridge).not.toHaveBeenCalled();
  });

  it("422s with incomplete ad indices when a cohort ad isn't complete", async () => {
    const creatives = [
      { ad_index: 0, __status: "complete" },
      { ad_index: 1, __status: "incomplete" },
    ];
    const res = await runCreativeBridge({ supabase: mockSupabase(creatives), userId: "u", planId: "p" });
    expect(res.ok).toBe(false);
    expect(res.httpStatus).toBe(422);
    expect(res.incomplete_ad_indices).toEqual([1]);
    expect(persistBridge).not.toHaveBeenCalled();
  });

  it("422s when the bridge produces zero ads", async () => {
    persistBridge.mockResolvedValue({ experiment_count: 1, ad_count: 0 });
    const creatives = [{ ad_index: 0, __status: "complete" }];
    const res = await runCreativeBridge({ supabase: mockSupabase(creatives), userId: "u", planId: "p" });
    expect(res.ok).toBe(false);
    expect(res.httpStatus).toBe(422);
  });

  it("500s (does not throw) when the bridge throws", async () => {
    persistBridge.mockRejectedValue(new Error("db down"));
    const creatives = [{ ad_index: 0, __status: "complete" }];
    const res = await runCreativeBridge({ supabase: mockSupabase(creatives), userId: "u", planId: "p" });
    expect(res.ok).toBe(false);
    expect(res.httpStatus).toBe(500);
    expect(res.error).toMatch(/db down/);
  });

  it("succeeds: bridges and returns the completed cohort for backfill", async () => {
    persistBridge.mockResolvedValue({ experiment_count: 2, ad_count: 3 });
    const creatives = [
      { ad_index: 0, __status: "complete" },
      { ad_index: 1, __status: "complete" },
    ];
    const res = await runCreativeBridge({ supabase: mockSupabase(creatives), userId: "u", planId: "p" });
    expect(res.ok).toBe(true);
    expect(res.httpStatus).toBe(200);
    expect(res.bridged).toEqual({ experiment_count: 2, ad_count: 3 });
    expect(res.creatives).toBe(creatives);
    expect(persistBridge).toHaveBeenCalledWith({ supabase: expect.anything(), userId: "u", planId: "p", creatives, planData: null });
  });
});
