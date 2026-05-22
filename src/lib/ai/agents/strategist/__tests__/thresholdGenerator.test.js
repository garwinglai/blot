import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Mock the router BEFORE importing thresholdGenerator ──────────────────
// The orchestrator imports generateObjectWithFallback from
// @/lib/ai/core/router. We control what the LLM "returns" per test by
// reassigning mockState.aiResponse.

const mockState = {
  aiResponse: null,
  aiThrow: null,
  learnings: { complete: false, thresholds: {}, sample_counts: {} },
  cacheHit: null,
  insertedRowId: "ct-row-1",
};

vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(async () => {
    if (mockState.aiThrow) throw mockState.aiThrow;
    return { object: mockState.aiResponse };
  }),
}));

vi.mock("../thresholdGeneratorCache", () => ({
  readFromLearnings: vi.fn(async () => mockState.learnings),
  readFromCache: vi.fn(async () => mockState.cacheHit),
  writeThresholdSet: vi.fn(async () => mockState.insertedRowId),
  MIN_LEARNING_SAMPLES: 5,
}));

import {
  generateThresholds,
  applyValidationRules,
  __test__ as orchTest,
} from "../thresholdGenerator";
import {
  readFromLearnings,
  readFromCache,
  writeThresholdSet,
} from "../thresholdGeneratorCache";

// ── Test fixtures ─────────────────────────────────────────────────────────

const VALID_PRODUCT = {
  industry: "Skincare",
  type: "physical_product",
  name: "Hydrating Serum",
  aov_cents: 6000,
  margin_pct: 60,
};

const VALID_INTENT = {
  planned_audience_role: "cold",
  planned_optimization_event: "PURCHASE",
  planned_daily_budget_cents: 5000,
  objective: "OUTCOME_SALES",
  current_iso_date: "2026-05-22T00:00:00Z",
  planned_geo: { countries: ["US"] },
};

const TRIGGERS = ["fatigue_frequency", "kill_spend_multiplier"];

const VALID_AI_RESPONSE = {
  declined: false,
  thresholds: {
    fatigue_frequency: {
      low: 3.5,
      mid: 4.0,
      high: 4.5,
      unit: "frequency",
      confidence: "moderate",
      sources: [{ name: "Foxwell 2025 Newsletter", year: 2025, note: "skincare cohorts" }],
      reasoning: "Cold skincare audiences hit fatigue around freq 4 based on Foxwell 2025 data.",
    },
    kill_spend_multiplier: {
      low: 1.5,
      mid: 2.0,
      high: 2.5,
      unit: "multiplier",
      confidence: "high",
      sources: [{ name: "CTC 2025 State of DTC", year: 2025 }],
      reasoning: "Standard 2x CPA kill rule from CTC 2025.",
    },
  },
  overall_reasoning: "Mid-AOV skincare, cold audience, mid budget — typical thresholds.",
  caveats: [],
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  mockState.aiResponse = VALID_AI_RESPONSE;
  mockState.aiThrow = null;
  mockState.learnings = { complete: false, thresholds: {}, sample_counts: {} };
  mockState.cacheHit = null;
  mockState.insertedRowId = "ct-row-1";
  readFromLearnings.mockClear();
  readFromCache.mockClear();
  writeThresholdSet.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── Input validation ─────────────────────────────────────────────────────

describe("generateThresholds — input validation", () => {
  it("declines when product.industry is missing", async () => {
    const r = await generateThresholds({
      product: {},
      intent: VALID_INTENT,
      triggers: TRIGGERS,
    });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/industry required/i);
    expect(r.source).toBe("fallback");
  });

  it("declines when no triggers requested", async () => {
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: [],
    });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/no triggers/i);
  });

  it("declines on unknown trigger names", async () => {
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: ["fatigue_frequency", "not_a_real_trigger"],
    });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/unknown trigger.*not_a_real_trigger/i);
  });

  it("declines when planId is provided but userId is missing", async () => {
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
      planId: "plan-1",
    });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toMatch(/userId required/i);
  });
});

// ── Tier 1: Learnings ────────────────────────────────────────────────────

describe("generateThresholds — Tier 1 (learnings)", () => {
  it("uses learnings when complete", async () => {
    mockState.learnings = {
      complete: true,
      thresholds: {
        fatigue_frequency: {
          low: 3.0, mid: 3.8, high: 4.2,
          unit: "fatigue_frequency",
          confidence: "moderate",
          sources: [{ name: "Blot empirical learnings", year: 2026 }],
          reasoning: "Empirical from 12 verdicts.",
        },
        kill_spend_multiplier: {
          low: 1.4, mid: 1.9, high: 2.3,
          unit: "kill_spend_multiplier",
          confidence: "high",
          sources: [{ name: "Blot empirical learnings", year: 2026 }],
          reasoning: "Empirical from 22 verdicts.",
        },
      },
      sample_counts: { fatigue_frequency: 12, kill_spend_multiplier: 22 },
    };

    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
    });
    expect(r.source).toBe("learnings");
    expect(r.declined).toBe(false);
    expect(r.thresholds.fatigue_frequency.mid).toBe(3.8);
    expect(r.thresholds.kill_spend_multiplier.confidence).toBe("high");
  });

  it("falls through to cache then LLM when learnings incomplete", async () => {
    mockState.learnings = { complete: false, thresholds: {}, sample_counts: {} };
    mockState.cacheHit = null;
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
    });
    expect(r.source).toBe("llm");
    expect(readFromCache).toHaveBeenCalledOnce();
  });
});

// ── Tier 2: Cache ────────────────────────────────────────────────────────

describe("generateThresholds — Tier 2 (cache)", () => {
  it("returns cached thresholds when cache hits", async () => {
    mockState.cacheHit = {
      id: "ct-cached-1",
      plan_id: "plan-other",
      user_id: "user-other",
      bucket_key: "abc",
      generated_at: "2026-05-15T00:00:00Z",
      generated_by: "llm",
      llm_confidence: 0.7,
      llm_reasoning: "Original generated for plan-other.",
      thresholds: VALID_AI_RESPONSE.thresholds,
    };

    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
    });
    expect(r.source).toBe("cache");
    expect(r.declined).toBe(false);
    expect(r.thresholds.fatigue_frequency.mid).toBe(4.0);
  });

  it("passes parent_threshold_id to writeThresholdSet on cache hit when persisting", async () => {
    mockState.cacheHit = {
      id: "ct-cached-1",
      generated_at: "2026-05-15T00:00:00Z",
      generated_by: "llm",
      llm_confidence: 0.7,
      llm_reasoning: "Original.",
      thresholds: VALID_AI_RESPONSE.thresholds,
    };

    await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
      planId: "plan-new",
      userId: "user-new",
    });

    expect(writeThresholdSet).toHaveBeenCalledOnce();
    const arg = writeThresholdSet.mock.calls[0][0];
    expect(arg.generatedBy).toBe("cache");
    expect(arg.parentThresholdId).toBe("ct-cached-1");
    expect(arg.planId).toBe("plan-new");
    expect(arg.userId).toBe("user-new");
  });
});

// ── Tier 3: LLM ──────────────────────────────────────────────────────────

describe("generateThresholds — Tier 3 (LLM)", () => {
  it("invokes LLM and persists when planId provided", async () => {
    await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
      planId: "plan-x",
      userId: "user-x",
    });
    expect(writeThresholdSet).toHaveBeenCalledOnce();
    const arg = writeThresholdSet.mock.calls[0][0];
    expect(arg.generatedBy).toBe("llm");
    expect(arg.thresholds.fatigue_frequency.mid).toBe(4.0);
    expect(arg.llmConfidence).toBeGreaterThan(0);
    expect(arg.llmConfidence).toBeLessThanOrEqual(1);
  });

  it("does NOT persist when planId is absent", async () => {
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
    });
    expect(writeThresholdSet).not.toHaveBeenCalled();
    expect(r.source).toBe("llm");
    expect(r.threshold_set_id).toBeNull();
  });

  it("returns the inserted row id on persist", async () => {
    mockState.insertedRowId = "ct-row-42";
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
      planId: "plan-x",
      userId: "user-x",
    });
    expect(r.threshold_set_id).toBe("ct-row-42");
  });

  it("returns LLM result even when persist throws (DB failure non-fatal)", async () => {
    writeThresholdSet.mockRejectedValueOnce(new Error("db unreachable"));
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
      planId: "plan-x",
      userId: "user-x",
    });
    expect(r.declined).toBe(false);
    expect(r.source).toBe("llm");
    expect(r.threshold_set_id).toBeNull();
    expect(r.thresholds.fatigue_frequency.mid).toBe(4.0);
  });

  it("falls back to decline on LLM exception", async () => {
    mockState.aiThrow = new Error("provider 500");
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
    });
    expect(r.declined).toBe(true);
    expect(r.source).toBe("fallback");
    expect(r.decline_reason).toMatch(/AI temporarily unavailable.*provider 500/);
  });

  it("falls back to decline on LLM declined response", async () => {
    mockState.aiResponse = {
      declined: true,
      decline_reason: "No 2024+ data for this niche.",
      thresholds: {},
      overall_reasoning: "",
      caveats: [],
    };
    const r = await generateThresholds({
      product: VALID_PRODUCT,
      intent: VALID_INTENT,
      triggers: TRIGGERS,
    });
    expect(r.declined).toBe(true);
    expect(r.source).toBe("fallback");
    expect(r.decline_reason).toMatch(/no 2024\+ data/i);
  });
});

// ── applyValidationRules ─────────────────────────────────────────────────

describe("applyValidationRules", () => {
  it("returns declined output unchanged", () => {
    const declined = { declined: true, decline_reason: "x", thresholds: {}, overall_reasoning: "", caveats: [] };
    expect(applyValidationRules(declined, { triggers: TRIGGERS })).toEqual(declined);
  });

  it("sorts out-of-order ranges", () => {
    const input = {
      declined: false,
      thresholds: {
        fatigue_frequency: {
          low: 5.0, mid: 3.0, high: 4.0,
          unit: "frequency",
          confidence: "high",
          sources: [{ name: "Foxwell 2025", year: 2025 }],
          reasoning: "x",
        },
      },
      overall_reasoning: "",
      caveats: [],
    };
    const out = applyValidationRules(input, { triggers: ["fatigue_frequency"] });
    expect(out.thresholds.fatigue_frequency.low).toBe(3.0);
    expect(out.thresholds.fatigue_frequency.mid).toBe(4.0);
    expect(out.thresholds.fatigue_frequency.high).toBe(5.0);
    expect(out.caveats.some((c) => c.includes("out-of-order"))).toBe(true);
  });

  it("widens narrow bands", () => {
    const input = {
      declined: false,
      thresholds: {
        fatigue_frequency: {
          low: 4.0, mid: 4.2, high: 4.5,  // ratio 1.125 < 1.3
          unit: "frequency",
          confidence: "high",
          sources: [{ name: "Foxwell 2025", year: 2025 }],
          reasoning: "x",
        },
      },
      overall_reasoning: "",
      caveats: [],
    };
    const out = applyValidationRules(input, { triggers: ["fatigue_frequency"] });
    expect(out.thresholds.fatigue_frequency.high).toBeGreaterThanOrEqual(6.0); // 4.0 * 1.5
    expect(out.caveats.some((c) => c.includes("narrow band"))).toBe(true);
  });

  it("downgrades confidence one notch for 2024 sources", () => {
    const input = {
      declined: false,
      thresholds: {
        kill_spend_multiplier: {
          low: 1.5, mid: 2.0, high: 2.5,
          unit: "multiplier",
          confidence: "high",
          sources: [{ name: "Old Foxwell", year: 2024 }],
          reasoning: "x",
        },
      },
      overall_reasoning: "",
      caveats: [],
    };
    const out = applyValidationRules(input, { triggers: ["kill_spend_multiplier"] });
    expect(out.thresholds.kill_spend_multiplier.confidence).toBe("moderate");
    expect(out.caveats.some((c) => c.includes("downgraded"))).toBe(true);
  });

  it("forces declined=true when all requested triggers are null", () => {
    const input = {
      declined: false,
      thresholds: { fatigue_frequency: null, kill_spend_multiplier: null },
      overall_reasoning: "",
      caveats: [],
    };
    const out = applyValidationRules(input, { triggers: TRIGGERS });
    expect(out.declined).toBe(true);
    expect(out.decline_reason).toMatch(/all requested triggers returned null/i);
  });

  it("stamps unit from KNOWN_TRIGGERS when LLM omitted it", () => {
    const input = {
      declined: false,
      thresholds: {
        fatigue_frequency: {
          low: 3.5, mid: 4.0, high: 4.5,
          // unit intentionally omitted
          confidence: "high",
          sources: [{ name: "Foxwell 2025", year: 2025 }],
          reasoning: "x",
        },
      },
      overall_reasoning: "",
      caveats: [],
    };
    const out = applyValidationRules(input, { triggers: ["fatigue_frequency"] });
    expect(out.thresholds.fatigue_frequency.unit).toBe("frequency");
  });
});

// ── _aggregateConfidence ─────────────────────────────────────────────────

describe("_aggregateConfidence", () => {
  it("maps high/moderate/low to 1.0 / 0.66 / 0.33 and averages", () => {
    const result = {
      thresholds: {
        a: { confidence: "high" },
        b: { confidence: "moderate" },
      },
    };
    const score = orchTest._aggregateConfidence(result, ["a", "b"]);
    expect(score).toBeCloseTo((1.0 + 0.66) / 2, 3);
  });

  it("returns null when no triggers populated", () => {
    const result = { thresholds: { a: null, b: null } };
    const score = orchTest._aggregateConfidence(result, ["a", "b"]);
    expect(score).toBeNull();
  });

  it("ignores triggers with null ranges", () => {
    const result = {
      thresholds: {
        a: { confidence: "high" },
        b: null,
      },
    };
    const score = orchTest._aggregateConfidence(result, ["a", "b"]);
    expect(score).toBe(1.0);
  });
});
