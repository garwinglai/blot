import { describe, it, expect } from "vitest";
import { evaluateAdSet, evaluateAdCohort, chiSquareHomogeneity, gradeConfidence, cohortFromFresh, summarizeAdWinners } from "../evaluateAdWinners";

// Normalized per-ad metric (ledger units: cents + percent + counts).
function ad({ id, adsetId = "s1", conversions = 0, impressions = 0, ctr = 0, cpa_cents = 0, spend_cents = 0 }) {
  return { id, adsetId, conversions, impressions, ctr, cpa_cents, spend_cents };
}

describe("chiSquareHomogeneity", () => {
  it("directional when < 2 ads deliver", () => {
    expect(chiSquareHomogeneity([ad({ id: "a", impressions: 1000, conversions: 10 })]).method).toBe("directional");
  });
  it("directional when no conversions", () => {
    const r = chiSquareHomogeneity([ad({ id: "a", impressions: 1000 }), ad({ id: "b", impressions: 1000 })]);
    expect(r.passed).toBe(false);
    expect(r.reason).toMatch(/no conversions/);
  });
  it("directional when expected cell < 5 (too little volume)", () => {
    const r = chiSquareHomogeneity([ad({ id: "a", impressions: 1000, conversions: 2 }), ad({ id: "b", impressions: 1000, conversions: 1 })]);
    expect(r.method).toBe("directional");
    expect(r.reason).toMatch(/expected cell/);
  });
  it("computes + passes on a clear, high-volume difference", () => {
    const r = chiSquareHomogeneity([
      ad({ id: "a", impressions: 5000, conversions: 150 }),
      ad({ id: "b", impressions: 5000, conversions: 50 }),
    ]);
    expect(r.method).toBe("chi_square");
    expect(r.df).toBe(1);
    expect(r.passed).toBe(true);
    expect(r.statistic).toBeGreaterThan(r.critical);
  });
  it("computes but does NOT pass when rates are basically equal", () => {
    const r = chiSquareHomogeneity([
      ad({ id: "a", impressions: 5000, conversions: 100 }),
      ad({ id: "b", impressions: 5000, conversions: 98 }),
    ]);
    expect(r.method).toBe("chi_square");
    expect(r.passed).toBe(false);
  });
});

describe("gradeConfidence", () => {
  const strong = { method: "chi_square", passed: true, statistic: 40, critical: 3.841 };
  const weak = { method: "chi_square", passed: false, statistic: 1, critical: 3.841 };
  const directional = { method: "directional", passed: false, reason: "expected cell < 5" };

  it("single ad → directional (nothing to compare)", () => {
    expect(gradeConfidence({ variantCount: 1 }).confidence).toBe("directional");
  });
  it("no conversions (ctr metric) → directional", () => {
    const g = gradeConfidence({ variantCount: 3, metric: "ctr" });
    expect(g.confidence).toBe("directional");
    expect(g.confidence_reasons[0]).toMatch(/click-through only/);
  });
  it("high volume + significant + clean → high", () => {
    const g = gradeConfidence({ winnerConversions: 80, separationPct: 40, chiSquare: strong, learningStatus: "SUCCESS", completed: true, variantCount: 2, metric: "cpa" });
    expect(g.confidence).toBe("high");
  });
  it("directional significance caps a big-sample winner at moderate", () => {
    const g = gradeConfidence({ winnerConversions: 80, separationPct: 40, chiSquare: directional, completed: true, variantCount: 2, metric: "cpa" });
    expect(g.confidence).toBe("moderate");
  });
  it("weak separation caps at low even with volume", () => {
    const g = gradeConfidence({ winnerConversions: 80, separationPct: 5, chiSquare: strong, completed: true, variantCount: 2, metric: "cpa" });
    expect(g.confidence).toBe("low");
    expect(g.confidence_reasons.some((r) => /too close/.test(r))).toBe(true);
  });
  it("Meta-allocated win caps at moderate (real signal, not a clean head-to-head)", () => {
    const g = gradeConfidence({ winnerConversions: 80, separationPct: 40, chiSquare: strong, completed: true, variantCount: 2, metric: "cpa", metaAllocated: true });
    expect(g.confidence).toBe("moderate");
    expect(g.confidence_reasons.some((r) => /Meta's pick/.test(r))).toBe(true);
  });
  it("active learning discounts one tier", () => {
    const base = gradeConfidence({ winnerConversions: 20, separationPct: 40, chiSquare: weak, completed: true, variantCount: 2, metric: "cpa" });
    expect(base.confidence).toBe("moderate");
    const learning = gradeConfidence({ winnerConversions: 20, separationPct: 40, chiSquare: weak, learningStatus: "LEARNING", completed: true, variantCount: 2, metric: "cpa" });
    expect(learning.confidence).toBe("low");
  });
  it("early stop caps at moderate", () => {
    const g = gradeConfidence({ winnerConversions: 80, separationPct: 40, chiSquare: strong, learningStatus: "SUCCESS", completed: false, variantCount: 2, metric: "cpa" });
    expect(g.confidence).toBe("moderate");
    expect(g.confidence_reasons.some((r) => /stopped before/.test(r))).toBe(true);
  });
  it("thin winner stays directional", () => {
    const g = gradeConfidence({ winnerConversions: 2, separationPct: 40, chiSquare: directional, completed: true, variantCount: 2, metric: "cpa" });
    expect(g.confidence).toBe("directional");
  });
});

describe("evaluateAdSet", () => {
  it("returns null when fewer than 2 ads delivered", () => {
    expect(evaluateAdSet([ad({ id: "a", impressions: 1000, conversions: 10, cpa_cents: 500 })])).toBeNull();
    expect(evaluateAdSet([])).toBeNull();
    expect(evaluateAdSet(null)).toBeNull();
  });

  it("ranks the winner by lowest CPA, grades high on a clean, balanced test", () => {
    const res = evaluateAdSet(
      [
        ad({ id: "win", impressions: 5000, conversions: 150, cpa_cents: 400, ctr: 2.1 }),
        ad({ id: "lose", impressions: 5000, conversions: 50, cpa_cents: 1200, ctr: 1.0 }),
      ],
      { learningStatus: "SUCCESS", completed: true },
    );
    expect(res.metric).toBe("cpa");
    expect(res.winners[0].id).toBe("win");
    expect(res.winners[0].separation_pct).toBe(67); // (1200-400)/1200
    expect(res.winner_impression_share).toBe(0.5);
    expect(res.meta_allocated).toBe(false);
    expect(res.confidence).toBe("high");
  });

  it("flags meta_allocated + caps at moderate when Meta fed the winner most delivery", () => {
    const res = evaluateAdSet(
      [
        ad({ id: "win", impressions: 9000, conversions: 150, cpa_cents: 400 }),
        ad({ id: "lose", impressions: 1000, conversions: 50, cpa_cents: 1200 }),
      ],
      { learningStatus: "SUCCESS", completed: true },
    );
    expect(res.winner_impression_share).toBe(0.9);
    expect(res.meta_allocated).toBe(true);
    // Volume + separation + significance are strong, but Meta's concentration means
    // it's Meta's pick, not a clean head-to-head — a real but softer signal.
    expect(res.confidence).toBe("moderate");
  });

  /**
   * ⚠️ NOBODY CONVERTED, SO NOBODY WON. This used to rank on click rate and hand back
   * that ad as the winner, floored to `directional` so no consumer could trust it — a
   * shape that said "here is your winner" while the grade said "not the actual result",
   * leaving every reader to know which half to believe. At a small budget every read is
   * this read, so the learning loop was permanently silent and still reporting winners.
   *
   * A campaign is judged on the conversion it is buying. Without enough of them the answer
   * is "not readable yet", not a different answer to a different question.
   */
  it("reports no winner at all when nobody converted", () => {
    const res = evaluateAdSet([
      ad({ id: "a", impressions: 2000, ctr: 3.0 }),
      ad({ id: "b", impressions: 2000, ctr: 1.5 }),
    ]);
    expect(res.readable).toBe(false);
    expect(res.metric).toBeNull();
    expect(res.winners).toEqual([]);
    expect(res.losers).toEqual([]);
    expect(res.confidence).toBe("directional");
    expect(res.confidence_reasons[0]).toContain("nothing has converted yet");
  });

  // Click rate still gets reported — as a leading indicator sitting beside the empty
  // verdict, never inside it. It is what lets Blot say something true early without
  // teaching itself that the click-winner was the angle that worked.
  it("reports click rate as context, flagged as not a verdict", () => {
    const res = evaluateAdSet([
      ad({ id: "a", impressions: 2000, ctr: 3.0 }),
      ad({ id: "b", impressions: 2000, ctr: 1.5 }),
    ]);
    expect(res.early_signal.leader_id).toBe("a");
    expect(res.early_signal.separation_pct).toBe(100);
    expect(res.early_signal.note).toContain("never decides a winner");
    // 2,000 views each is under the playbook's 5,000 floor, so it is a hint about a hint.
    expect(res.early_signal.views_each_ready).toBe(false);
  });

  it("marks the attention read ready once each ad clears the views floor", () => {
    const res = evaluateAdSet([
      ad({ id: "a", impressions: 6000, ctr: 3.0 }),
      ad({ id: "b", impressions: 6000, ctr: 1.5 }),
    ]);
    expect(res.early_signal.views_each_ready).toBe(true);
    // Still no winner. A readable attention signal is not a readable result.
    expect(res.readable).toBe(false);
    expect(res.winners).toEqual([]);
  });

  it("grades a real-but-thin win as low/directional, never silent", () => {
    const res = evaluateAdSet(
      [
        ad({ id: "win", impressions: 800, conversions: 4, cpa_cents: 600 }),
        ad({ id: "lose", impressions: 800, conversions: 2, cpa_cents: 1400 }),
      ],
      { learningStatus: "LEARNING", completed: true },
    );
    expect(res.winners[0].id).toBe("win");
    expect(["directional", "low"]).toContain(res.confidence);
  });
});

describe("evaluateAdCohort", () => {
  it("evaluates each ad set independently, never comparing across sets", () => {
    const { adSets } = evaluateAdCohort(
      [
        // Set A — clean, balanced
        ad({ id: "a1", adsetId: "A", impressions: 5000, conversions: 150, cpa_cents: 400 }),
        ad({ id: "a2", adsetId: "A", impressions: 5000, conversions: 50, cpa_cents: 1200 }),
        // Set B — a different audience; its own read
        ad({ id: "b1", adsetId: "B", impressions: 4000, conversions: 40, cpa_cents: 700 }),
        ad({ id: "b2", adsetId: "B", impressions: 4000, conversions: 35, cpa_cents: 800 }),
      ],
      { learningStatusByAdSet: { A: "SUCCESS", B: "LEARNING" }, completed: true },
    );
    expect(adSets).toHaveLength(2);
    const A = adSets.find((s) => s.adsetId === "A");
    const B = adSets.find((s) => s.adsetId === "B");
    expect(A.winners[0].id).toBe("a1");
    expect(B.winners[0].id).toBe("b1");
    // B is in learning + a slim 12% separation → weaker than A.
    expect(TIERS_ORDER.indexOf(B.confidence)).toBeLessThanOrEqual(TIERS_ORDER.indexOf(A.confidence));
  });

  it("skips ad sets with only one delivering ad", () => {
    const { adSets } = evaluateAdCohort([
      ad({ id: "solo", adsetId: "A", impressions: 3000, conversions: 30, cpa_cents: 500 }),
      ad({ id: "b1", adsetId: "B", impressions: 3000, conversions: 30, cpa_cents: 500 }),
      ad({ id: "b2", adsetId: "B", impressions: 3000, conversions: 20, cpa_cents: 900 }),
    ]);
    expect(adSets.map((s) => s.adsetId)).toEqual(["B"]);
  });
});

const TIERS_ORDER = ["directional", "low", "moderate", "high"];

describe("cohortFromFresh", () => {
  it("maps adSummaries + adSetSummaries into a graded cohort", () => {
    const fresh = {
      adSummaries: [
        { id: "a1", adsetId: "s1", conversions: 20, impressions: 5000, ctr: 2, costPerResult: 300, spend: 6000 },
        { id: "a2", adsetId: "s1", conversions: 4, impressions: 5000, ctr: 1, costPerResult: 900, spend: 3600 },
      ],
      adSetSummaries: [{ id: "s1", learningStatus: "SUCCESS" }],
    };
    const cohort = cohortFromFresh(fresh);
    expect(cohort.adSets).toHaveLength(1);
    expect(cohort.adSets[0].adsetId).toBe("s1");
  });

  it("returns null when there are fewer than two ads to compare", () => {
    expect(cohortFromFresh({ adSummaries: [{ id: "a1" }] })).toBeNull();
    expect(cohortFromFresh({})).toBeNull();
    expect(cohortFromFresh(null)).toBeNull();
  });
});

describe("summarizeAdWinners", () => {
  it("returns one compact line per ad set that has a winner", () => {
    const cohort = {
      adSets: [
        { adsetId: "s1", metric: "cpa", confidence: "high", meta_allocated: false, significance: { p_lt_05: true }, winners: [{ id: "a1", reason: "lower CPA" }] },
      ],
    };
    expect(summarizeAdWinners(cohort)).toEqual([
      { adset_id: "s1", winner_ad_id: "a1", readable: true, metric: "cpa", confidence: "high", significant: true, meta_allocated: false, reason: "lower CPA" },
    ]);
  });

  /**
   * ⚠️ A SET WITH NO WINNER SAYS SO INSTEAD OF VANISHING. It used to be skipped, so an ad
   * set with no conversions dropped out of the analyst's fact sheet entirely and "which ad
   * is winning?" got answered from whatever else happened to be in context. Silence is the
   * one answer that reads as an answer while carrying no information.
   */
  it("says a set is not readable rather than leaving it out", () => {
    const early = { metric: "ctr", leader_id: "a1", views_each_ready: false };
    const out = summarizeAdWinners({ adSets: [{ adsetId: "s1", winners: [], early_signal: early }] });
    expect(out).toEqual([
      { adset_id: "s1", winner_ad_id: null, readable: false, reason: "No ad has converted yet, so there is no winner to report. The call waits for results.", early_signal: early },
    ]);
  });

  it("returns null only when there is nothing to report at all", () => {
    expect(summarizeAdWinners({ adSets: [] })).toBeNull();
    expect(summarizeAdWinners(null)).toBeNull();
  });
});
