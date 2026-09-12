import { describe, it, expect } from "vitest";
import {
  readLivingState,
  normalizeLivingStateUpdate,
  applyLivingStateUpdate,
  livingStateWarrantsVersionBump,
  seedLivingState,
} from "../livingState";

const AT = "2026-07-08T12:00:00.000Z";

describe("readLivingState", () => {
  it("returns null when the plan has no living_state", () => {
    expect(readLivingState({})).toBeNull();
    expect(readLivingState(null)).toBeNull();
    expect(readLivingState({ living_state: {} })).toBeNull();
  });

  it("returns null for an empty scaffold (no status, phase, decisions, or watch-fors)", () => {
    expect(readLivingState({ living_state: { decided: [], watching_for: [] } })).toBeNull();
  });

  it("reads and cleans a populated living_state", () => {
    const ls = readLivingState({
      living_state: {
        thesis_status: "at_risk",
        phase: "reading",
        decided: [{ decision: "Killed the eco angle — 0 sales in 4 days", at: AT }, { decision: "  " }],
        watching_for: [{ watch: "CPA above $50 for 2 more days", decision: "kill" }, { decision: "no watch" }],
        updated_at: AT,
        analysis_count: 2,
      },
    });
    expect(ls.thesis_status).toBe("at_risk");
    expect(ls.phase).toBe("reading");
    expect(ls.decided).toHaveLength(1); // blank dropped
    expect(ls.watching_for).toHaveLength(1); // entry with no `watch` dropped
    expect(ls.analysis_count).toBe(2);
  });

  it("nulls out invalid enum values without throwing", () => {
    const ls = readLivingState({
      living_state: { thesis_status: "bogus", phase: "nonsense", decided: [{ decision: "x" }] },
    });
    expect(ls.thesis_status).toBeNull();
    expect(ls.phase).toBeNull();
    expect(ls.decided).toHaveLength(1);
  });
});

describe("normalizeLivingStateUpdate", () => {
  it("returns null for junk / empty updates", () => {
    expect(normalizeLivingStateUpdate(null)).toBeNull();
    expect(normalizeLivingStateUpdate({})).toBeNull();
    expect(normalizeLivingStateUpdate({ thesis_status: "bogus", decided: [], watching_for: [] })).toBeNull();
  });

  it("accepts decisions as strings or objects, watch-fors as strings or objects", () => {
    const n = normalizeLivingStateUpdate({
      thesis_status: "holding",
      phase: "scaling",
      decided: ["Scaled to $150/day", { decision: "Confirmed close rate 22%" }, "  "],
      watching_for: ["ROAS holds >2.5 through day 10", { watch: "frequency > 3", decision: "refresh creative" }],
    });
    expect(n.thesis_status).toBe("holding");
    expect(n.phase).toBe("scaling");
    expect(n.newDecisions).toEqual(["Scaled to $150/day", "Confirmed close rate 22%"]);
    expect(n.watching_for).toEqual([
      { watch: "ROAS holds >2.5 through day 10", decision: "" },
      { watch: "frequency > 3", decision: "refresh creative" },
    ]);
  });

  it("caps watch-fors to the max", () => {
    const many = Array.from({ length: 20 }, (_, i) => `watch ${i}`);
    const n = normalizeLivingStateUpdate({ watching_for: many });
    expect(n.watching_for.length).toBe(8);
  });
});

describe("applyLivingStateUpdate", () => {
  it("returns the plan untouched on a no-op update", () => {
    const pd = { objective: "OUTCOME_SALES" };
    expect(applyLivingStateUpdate(pd, {})).toBe(pd);
  });

  it("seeds a fresh living_state on the first analysis", () => {
    const next = applyLivingStateUpdate(
      { objective: "OUTCOME_SALES" },
      { thesis_status: "too_early", phase: "learning", watching_for: ["gather 50 conversions to exit learning"] },
      { at: AT },
    );
    expect(next.objective).toBe("OUTCOME_SALES"); // untouched siblings
    expect(next.living_state.thesis_status).toBe("too_early");
    expect(next.living_state.analysis_count).toBe(1);
    expect(next.living_state.watching_for).toHaveLength(1);
    expect(next.living_state.updated_at).toBe(AT);
  });

  it("APPENDS new decisions (durable history), deduped, and REPLACES the watch-list", () => {
    const prev = applyLivingStateUpdate({}, {
      thesis_status: "holding",
      decided: ["Killed eco angle"],
      watching_for: ["CPA above $50 → kill"],
    }, { at: AT });

    const next = applyLivingStateUpdate(prev, {
      thesis_status: "at_risk",
      decided: ["Killed eco angle", "Paused the retargeting set"], // first is a dup
      watching_for: ["ROAS below 1.5 for 2 days → pause"], // fully replaces prior watch-list
    }, { at: "2026-07-09T12:00:00.000Z" });

    expect(next.living_state.thesis_status).toBe("at_risk");
    expect(next.living_state.decided.map((d) => d.decision)).toEqual([
      "Killed eco angle",
      "Paused the retargeting set",
    ]); // dup collapsed, new appended
    expect(next.living_state.watching_for).toEqual([{ watch: "ROAS below 1.5 for 2 days → pause", decision: "" }]);
    expect(next.living_state.analysis_count).toBe(2);
  });

  it("keeps the prior watch-list when an update names none (never silently wiped)", () => {
    const prev = applyLivingStateUpdate({}, { watching_for: ["CPA above $50 → kill"] }, { at: AT });
    const next = applyLivingStateUpdate(prev, { thesis_status: "holding" }, { at: AT });
    expect(next.living_state.watching_for).toEqual([{ watch: "CPA above $50 → kill", decision: "" }]);
  });

  it("caps the durable decision log", () => {
    let pd = {};
    for (let i = 0; i < 20; i++) {
      pd = applyLivingStateUpdate(pd, { decided: [`decision ${i}`] }, { at: AT });
    }
    expect(pd.living_state.decided.length).toBe(12);
    expect(pd.living_state.decided[0].decision).toBe("decision 8"); // oldest trimmed
  });
});

describe("seedLivingState", () => {
  it("returns null when the objective is unknown", () => {
    expect(seedLivingState({})).toBeNull();
    expect(seedLivingState({ objective: null })).toBeNull();
  });

  it("seeds a conversion plan with break-even, no-conversions, and dormant watch-fors", () => {
    const s = seedLivingState({ objective: "OUTCOME_SALES", breakEvenCpaCents: 4950 });
    expect(s.thesis_status).toBe("too_early");
    expect(s.phase).toBe("learning");
    expect(s.decided).toEqual([]);
    expect(s.analysis_count).toBe(0);
    const watches = s.watching_for.map((w) => w.watch).join(" | ");
    // Exact, not rounded: 4,950¢ is $49.50 and a threshold is not a place to round.
    expect(watches).toContain("$49.50 break-even");
    // The noun follows the objective now, so a SALES plan says "sales".
    expect(watches).toMatch(/no sales/i);
  });

  it("omits the break-even watch-for when no break-even is known", () => {
    const s = seedLivingState({ objective: "SALES", breakEvenCpaCents: null });
    expect(s.watching_for.some((w) => /break-even/.test(w.watch))).toBe(false);
    // no-conversions + anomaly + dormant (no break-even one; no deadline/pacing
    // without an end_date + budget in the input; learning-exit condition removed)
    expect(s.watching_for.length).toBe(3);
    expect(s.watching_for.some((w) => /stops delivering/.test(w.watch))).toBe(true);
  });

  it("seeds an upper-funnel plan with a cost-per-result watch-for (cents-precise) + fatigue", () => {
    const s = seedLivingState({ objective: "OUTCOME_TRAFFIC", expectedCostPerResultCents: 45, projectedWeeklyResults: 7000 });
    const watches = s.watching_for.map((w) => w.watch);
    expect(watches[0]).toContain("$0.45"); // a 45¢ click must not round to $0
    expect(watches.some((w) => w.includes("7,000"))).toBe(true);
    expect(watches.some((w) => /fatigue/i.test(w))).toBe(true);
  });

  it("upper-funnel falls back to the launch-estimate watch-for when no cost is grounded", () => {
    const s = seedLivingState({ objective: "AWARENESS" });
    expect(s.watching_for[0].watch).toMatch(/higher than the launch estimate/i);
    // no projected-volume line when none provided
    expect(s.watching_for.some((w) => /projected/.test(w.watch))).toBe(false);
  });

  it("hands off cleanly to the first analysis (seed becomes prev, watch-fors replaced)", () => {
    const seeded = { living_state: seedLivingState({ objective: "OUTCOME_SALES", breakEvenCpaCents: 4950 }) };
    const next = applyLivingStateUpdate(seeded, {
      thesis_status: "holding",
      decided: ["Cleared learning in 6 days"],
      watching_for: [{ watch: "CPA drifts above $45", decision: "watch closely" }],
    }, { at: AT });
    expect(next.living_state.analysis_count).toBe(1); // 0 (seed) + 1
    expect(next.living_state.decided.map((d) => d.decision)).toEqual(["Cleared learning in 6 days"]);
    expect(next.living_state.watching_for).toEqual([{ watch: "CPA drifts above $45", decision: "watch closely" }]);
  });
});

describe("livingStateWarrantsVersionBump", () => {
  it("bumps when the thesis status flips", () => {
    const prev = { living_state: { thesis_status: "holding", decided: [] } };
    const next = { living_state: { thesis_status: "broken", decided: [] } };
    expect(livingStateWarrantsVersionBump(prev, next)).toBe(true);
  });

  it("bumps when a new durable decision lands", () => {
    const prev = { living_state: { thesis_status: "holding", decided: [{ decision: "a" }] } };
    const next = { living_state: { thesis_status: "holding", decided: [{ decision: "a" }, { decision: "b" }] } };
    expect(livingStateWarrantsVersionBump(prev, next)).toBe(true);
  });

  it("does NOT bump on a routine watch-list refresh (same status, no new decision)", () => {
    const prev = { living_state: { thesis_status: "holding", decided: [{ decision: "a" }] } };
    const next = { living_state: { thesis_status: "holding", decided: [{ decision: "a" }] } };
    expect(livingStateWarrantsVersionBump(prev, next)).toBe(false);
  });
});
