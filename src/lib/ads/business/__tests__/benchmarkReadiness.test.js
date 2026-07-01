import { describe, it, expect } from "vitest";
import { hasUserLearnings, hasPlatformBenchmarks } from "../benchmarkReadiness";

// Mock supabase whose product_learnings/platform_benchmarks LIMIT-1 probe
// resolves to `data`. `throwOn` forces the query to throw (fail-open path).
function probeSupabase({ data = null, throwOn = null } = {}) {
  return {
    from: (table) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (throwOn === table) throw new Error("DB down");
          return { data };
        },
      };
      return chain;
    },
  };
}

describe("hasUserLearnings", () => {
  it("returns false when supabase or userId missing", async () => {
    expect(await hasUserLearnings(null, "u1")).toBe(false);
    expect(await hasUserLearnings(probeSupabase(), null)).toBe(false);
  });

  it("returns true when a learnings row exists", async () => {
    expect(await hasUserLearnings(probeSupabase({ data: { id: "x" } }), "u1")).toBe(true);
  });

  it("returns false when no learnings row", async () => {
    expect(await hasUserLearnings(probeSupabase({ data: null }), "u1")).toBe(false);
  });

  it("fail-open: returns true when the probe throws (run the layer, don't wrongly skip)", async () => {
    expect(await hasUserLearnings(probeSupabase({ throwOn: "product_learnings" }), "u1")).toBe(true);
  });
});

describe("hasPlatformBenchmarks", () => {
  it("returns false when supabase missing", async () => {
    expect(await hasPlatformBenchmarks(null)).toBe(false);
  });

  it("returns true when a platform_benchmarks row exists", async () => {
    expect(await hasPlatformBenchmarks(probeSupabase({ data: { id: "x" } }))).toBe(true);
  });

  it("returns false when the table is empty", async () => {
    expect(await hasPlatformBenchmarks(probeSupabase({ data: null }))).toBe(false);
  });

  it("fail-open: returns true when the probe throws", async () => {
    expect(await hasPlatformBenchmarks(probeSupabase({ throwOn: "platform_benchmarks" }))).toBe(true);
  });
});
