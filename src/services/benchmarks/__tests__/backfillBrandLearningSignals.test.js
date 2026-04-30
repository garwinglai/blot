import { describe, it, expect } from "vitest";
import { backfillBrandLearningSignals } from "../backfillBrandLearningSignals";

function mockSupabase({ brandings = [], learnings = [], updates = [] } = {}) {
  return {
    _updates: updates,
    from: function (table) {
      const ctx = { table, filters: {}, payload: null };
      const builder = {
        select: () => builder,
        update: (payload) => { ctx.payload = payload; return builder; },
        eq: (col, val) => { ctx.filters[col] = val; return builder; },
        then: undefined,
      };
      // For SELECT operations, make it awaitable
      builder.then = (resolve) => {
        if (table === "branding" && !ctx.payload) {
          resolve({ data: brandings.filter((b) => b.business_id === ctx.filters.business_id) });
        } else if (table === "branding" && ctx.payload) {
          updates.push({ id: ctx.filters.id, payload: ctx.payload });
          resolve({ error: null });
        } else if (table === "product_learnings") {
          resolve({ data: learnings });
        } else {
          resolve({ data: [] });
        }
      };
      return builder;
    },
  };
}

describe("backfillBrandLearningSignals", () => {
  it("returns missing_args when supabase or userId not provided", async () => {
    expect((await backfillBrandLearningSignals({})).reason).toBe("missing_args");
    expect((await backfillBrandLearningSignals({ supabase: {} })).reason).toBe("missing_args");
  });

  it("returns no_branding_row when user has no branding row", async () => {
    const r = await backfillBrandLearningSignals({
      supabase: mockSupabase({ brandings: [], learnings: [] }),
      userId: "u1",
    });
    expect(r.updated).toBe(0);
    expect(r.reason).toBe("no_branding_row");
  });

  it("aggregates winning angles + audiences and writes to branding", async () => {
    const updates = [];
    const r = await backfillBrandLearningSignals({
      supabase: mockSupabase({
        brandings: [{ id: "b1", business_id: "u1" }],
        learnings: [
          { winning_angles: ["bold_promise"], losing_angles: [], variance: { cpa_pct: 0 },
            audience_insights: { audience_type: "fitness_30s" }, actual_metrics: { cpa_cents: 4000 } },
          { winning_angles: ["fast_results"], losing_angles: [], variance: { cpa_pct: 10 },
            audience_insights: { audience_type: "fitness_30s" }, actual_metrics: { cpa_cents: 5000 } },
        ],
        updates,
      }),
      userId: "u1",
    });

    expect(r.updated).toBe(1);
    expect(r.signals.winning_angles.sort()).toEqual(["bold_promise", "fast_results"]);
    const aud = r.signals.winning_audiences.find((a) => a.audience_type === "fitness_30s");
    expect(aud.campaigns).toBe(2);
    expect(aud.avg_cpa_cents).toBe(4500);
    expect(r.signals.notes[0]).toContain("Backfilled from product_learnings");
    expect(updates[0].payload.learning_signals).toMatchObject(r.signals);
  });

  it("excludes decisive losers (variance.cpa_pct > 50) from winning sets", async () => {
    const r = await backfillBrandLearningSignals({
      supabase: mockSupabase({
        brandings: [{ id: "b1", business_id: "u1" }],
        learnings: [
          { winning_angles: ["bad_winner"], losing_angles: [], variance: { cpa_pct: 80 },
            audience_insights: { audience_type: "loser_aud" }, actual_metrics: { cpa_cents: 8000 } },
          { winning_angles: ["real_winner"], losing_angles: [], variance: { cpa_pct: 10 },
            audience_insights: { audience_type: "good_aud" }, actual_metrics: { cpa_cents: 4000 } },
        ],
      }),
      userId: "u1",
    });

    expect(r.signals.winning_angles).not.toContain("bad_winner");
    expect(r.signals.winning_angles).toContain("real_winner");
    expect(r.signals.winning_audiences.find((a) => a.audience_type === "loser_aud")).toBeUndefined();
    expect(r.signals.winning_audiences.find((a) => a.audience_type === "good_aud")).toBeDefined();
  });

  it("losing_angles always collected (even from losers)", async () => {
    const r = await backfillBrandLearningSignals({
      supabase: mockSupabase({
        brandings: [{ id: "b1", business_id: "u1" }],
        learnings: [
          { winning_angles: [], losing_angles: ["weak_offer"], variance: { cpa_pct: 80 },
            actual_metrics: { cpa_cents: 8000 } },
        ],
      }),
      userId: "u1",
    });
    expect(r.signals.losing_angles).toContain("weak_offer");
  });

  it("idempotent — re-running on the same data produces the same shape", async () => {
    const supabase1 = mockSupabase({
      brandings: [{ id: "b1", business_id: "u1" }],
      learnings: [
        { winning_angles: ["bold"], losing_angles: [], variance: { cpa_pct: 0 },
          audience_insights: { audience_type: "a" }, actual_metrics: { cpa_cents: 4000 } },
      ],
    });
    const r1 = await backfillBrandLearningSignals({ supabase: supabase1, userId: "u1" });
    const r2 = await backfillBrandLearningSignals({ supabase: supabase1, userId: "u1" });
    expect(r1.signals.winning_angles).toEqual(r2.signals.winning_angles);
    expect(r1.signals.winning_audiences).toEqual(r2.signals.winning_audiences);
  });
});
