import { describe, it, expect } from "vitest";
import {
  checkBudgetMath,
  checkCompliance,
  checkMetaConstraints,
  checkInternalConsistency,
  checkCitationValidity,
  makeCheckResult,
} from "../checks";

const SNAPSHOT = {
  campaign: {
    impressions: 50000,
    clicks: 750,
    conversions: 40,
    spend_cents: 50000,
    revenue_cents: 200000,
    cpa_cents: 1250,
    roas: 4.0,
    days_running: 7,
  },
  ad_sets: [{ ad_set_id: "as1" }],
  ads: [
    { ad_id: "ad-1", ad_set_id: "as1", days_in_window: 7, spend_cents: 50000 },
  ],
};

// ── makeCheckResult ──────────────────────────────────────────────────────

describe("makeCheckResult", () => {
  it("requires name + boolean passed", () => {
    expect(() => makeCheckResult({})).toThrow(/name/);
    expect(() => makeCheckResult({ name: "x", passed: "yes" })).toThrow(/boolean/);
  });

  it("rejects invalid severity", () => {
    expect(() => makeCheckResult({ name: "x", passed: true, severity: "fatal" })).toThrow(/severity/);
  });

  it("defaults severity to info", () => {
    const r = makeCheckResult({ name: "x", passed: true });
    expect(r.severity).toBe("info");
  });
});

// ── checkBudgetMath ──────────────────────────────────────────────────────

describe("checkBudgetMath", () => {
  it("passes when CPA + ROAS math is consistent", () => {
    const r = checkBudgetMath({ snapshot: SNAPSHOT }, { snapshot: SNAPSHOT });
    expect(r.passed).toBe(true);
  });

  it("fails on bogus CPA", () => {
    const bad = {
      ...SNAPSHOT,
      campaign: { ...SNAPSHOT.campaign, cpa_cents: 9999 }, // 9999 vs computed 1250
    };
    const r = checkBudgetMath({ snapshot: bad }, { snapshot: bad });
    expect(r.passed).toBe(false);
    expect(r.reason).toMatch(/CPA/);
  });

  it("fails on bogus ROAS", () => {
    const bad = {
      ...SNAPSHOT,
      campaign: { ...SNAPSHOT.campaign, roas: 100 }, // 100x vs computed 4
    };
    const r = checkBudgetMath({ snapshot: bad }, { snapshot: bad });
    expect(r.passed).toBe(false);
    expect(r.reason).toMatch(/ROAS/);
  });

  it("returns warning when snapshot missing", () => {
    const r = checkBudgetMath({}, {});
    expect(r.passed).toBe(false);
    expect(r.severity).toBe("warning");
  });
});

// ── checkCompliance ──────────────────────────────────────────────────────

describe("checkCompliance", () => {
  it("passes when no industry on profile", () => {
    const r = checkCompliance({}, {});
    expect(r.passed).toBe(true);
  });

  it("passes when text is benign for the industry", () => {
    const profile = { business: { industry: "beauty_personal_care" } };
    const output = {
      diagnosis: "Ad-1 hitting frequency threshold.",
      reasoning: "Frequency 4.5 above mid threshold.",
    };
    const r = checkCompliance(output, profile);
    expect(r.passed).toBe(true);
  });

  it("includes wildcard rule count even when no industry match", () => {
    const r = checkCompliance({ reasoning: "neutral text" }, { business: { industry: "fashion_apparel" } });
    expect(r.evidence?.rules_loaded).toBeGreaterThan(0);
  });
});

// ── checkMetaConstraints ─────────────────────────────────────────────────

describe("checkMetaConstraints", () => {
  it("passes on valid objective × optimization_event pair", () => {
    const profile = {
      intent: {
        objective: "OUTCOME_SALES",
        planned_optimization_event: "PURCHASE",
        planned_daily_budget_cents: 5000,
      },
    };
    const r = checkMetaConstraints({}, profile);
    expect(r.passed).toBe(true);
  });

  it("fails when objective × optimization_event combo is invalid", () => {
    const profile = {
      intent: {
        objective: "OUTCOME_AWARENESS",
        planned_optimization_event: "PURCHASE",
        planned_daily_budget_cents: 5000,
      },
    };
    const r = checkMetaConstraints({}, profile);
    expect(r.passed).toBe(false);
    expect(r.reason).toMatch(/incompatible/);
  });

  it("fails when daily budget below objective minimum", () => {
    const profile = {
      intent: {
        objective: "OUTCOME_SALES",
        planned_optimization_event: "PURCHASE",
        planned_daily_budget_cents: 100,
      },
    };
    const r = checkMetaConstraints({}, profile);
    expect(r.passed).toBe(false);
    expect(r.reason).toMatch(/minimum/);
  });

  it("fails on invalid CTA in creatives output", () => {
    const output = { creatives: [{ ad_index: 0, cta: "NOT_A_CTA" }] };
    const r = checkMetaConstraints(output, { intent: {} });
    expect(r.passed).toBe(false);
    expect(r.reason).toMatch(/CTA/i);
  });
});

// ── checkInternalConsistency ─────────────────────────────────────────────

describe("checkInternalConsistency", () => {
  it("passes when output is internally consistent", () => {
    const output = {
      diagnosis: "x",
      confidence: 92,
      recommended_action: { type: "kill_ad", target_id: "ad-1", detail: "x" },
      cited_metrics: [],
      snapshot: SNAPSHOT,
    };
    const r = checkInternalConsistency(output, { snapshot: SNAPSHOT });
    expect(r.passed).toBe(true);
  });

  it("fails when target_id doesn't exist", () => {
    const output = {
      confidence: 92,
      recommended_action: { type: "kill_ad", target_id: "ghost-ad", detail: "x" },
      snapshot: SNAPSHOT,
    };
    const r = checkInternalConsistency(output, { snapshot: SNAPSHOT });
    expect(r.passed).toBe(false);
    expect(r.reason).toMatch(/ghost-ad/);
  });

  it("fails on high-confidence + action=none contradiction", () => {
    const output = {
      confidence: 95,
      recommended_action: { type: "none", target_id: null, detail: "wait" },
    };
    const r = checkInternalConsistency(output, {});
    expect(r.passed).toBe(false);
  });

  it("fails on low-confidence + strong action mismatch", () => {
    const output = {
      confidence: 40,
      recommended_action: { type: "kill_ad", target_id: "ad-1", detail: "x" },
      snapshot: SNAPSHOT,
    };
    const r = checkInternalConsistency(output, { snapshot: SNAPSHOT });
    expect(r.passed).toBe(false);
    expect(r.reason).toMatch(/Confidence/);
  });

  it("fails when cited_metrics references non-resolving path", () => {
    const output = {
      confidence: 80,
      recommended_action: { type: "wait", target_id: null, detail: "x" },
      cited_metrics: ["campaign.does_not_exist"],
      snapshot: SNAPSHOT,
    };
    const r = checkInternalConsistency(output, { snapshot: SNAPSHOT });
    expect(r.passed).toBe(false);
  });
});

// ── checkCitationValidity ────────────────────────────────────────────────

describe("checkCitationValidity", () => {
  it("passes with empty sources", () => {
    const r = checkCitationValidity({}, {});
    expect(r.passed).toBe(true);
  });

  it("passes on well-formed sources", () => {
    const out = {
      thresholds: {
        fatigue_frequency: {
          sources: [{ name: "Foxwell 2025 Newsletter Nov", year: 2025, note: "skincare cohorts" }],
        },
      },
    };
    const r = checkCitationValidity(out, {});
    expect(r.passed).toBe(true);
  });

  it("fails on sub-2024 year", () => {
    const out = {
      thresholds: {
        fatigue_frequency: { sources: [{ name: "Foxwell 2023", year: 2023 }] },
      },
    };
    const r = checkCitationValidity(out, {});
    expect(r.passed).toBe(false);
    expect(r.evidence?.failures?.[0]).toMatch(/year/i);
  });

  it("fails on too-generic source name", () => {
    const out = {
      thresholds: {
        x: { sources: [{ name: "WordStream", year: 2025 }] },
      },
    };
    const r = checkCitationValidity(out, {});
    expect(r.passed).toBe(false);
    expect(r.evidence?.failures?.[0]).toMatch(/generic/);
  });
});
