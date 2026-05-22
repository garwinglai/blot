import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock the admin client BEFORE importing the module under test.
// The mock builds a small in-memory query builder we can configure per test.

const mockTables = {
  ad_outcomes: { rows: [], error: null },
  campaign_thresholds: { rows: [], error: null, inserts: [], updates: [] },
};

function makeQueryBuilder(tableName) {
  const state = {
    table: tableName,
    selectCols: null,
    filters: [],
    orderCol: null,
    limit: null,
    isUpdate: null,
    isInsert: null,
    isSelect: false,
    isMaybeSingle: false,
    isSingle: false,
    insertSelectCols: null,
  };

  const builder = {
    select(cols) {
      if (state.isInsert) {
        state.insertSelectCols = cols;
        return builder;
      }
      state.selectCols = cols;
      state.isSelect = true;
      return builder;
    },
    eq(col, val) {
      state.filters.push({ op: "eq", col, val });
      return builder;
    },
    in(col, vals) {
      state.filters.push({ op: "in", col, vals });
      return builder;
    },
    not(col, _op, val) {
      state.filters.push({ op: "not", col, val });
      return builder;
    },
    gte(col, val) {
      state.filters.push({ op: "gte", col, val });
      return builder;
    },
    order(col, opts) {
      state.orderCol = { col, ...opts };
      return builder;
    },
    limit(n) {
      state.limit = n;
      return builder;
    },
    maybeSingle: vi.fn(() => Promise.resolve(_run(state, "maybeSingle"))),
    single: vi.fn(() => Promise.resolve(_run(state, "single"))),
    insert(row) {
      state.isInsert = row;
      mockTables[tableName].inserts.push(row);
      return builder;
    },
    update(patch) {
      state.isUpdate = patch;
      return builder;
    },
    then(resolve) {
      // Awaiting the builder directly (e.g. after .update().eq()) goes here.
      return resolve(_run(state, "list"));
    },
  };
  return builder;
}

function _run(state, mode) {
  const tbl = mockTables[state.table];

  if (state.isUpdate) {
    // Apply update: find matching rows, record + mutate.
    const matches = tbl.rows.filter((r) =>
      state.filters.every((f) => {
        if (f.op === "eq") return r[f.col] === f.val;
        return true;
      }),
    );
    for (const m of matches) Object.assign(m, state.isUpdate);
    tbl.updates.push({ patch: state.isUpdate, filters: state.filters });
    return { data: matches, error: tbl.error };
  }

  if (state.isInsert) {
    if (tbl.error) return { data: null, error: tbl.error };
    const row = { ...state.isInsert };
    if (!row.id) row.id = `gen-${tbl.rows.length + 1}`;
    tbl.rows.push(row);
    return { data: row, error: null };
  }

  // Select path
  let rows = [...tbl.rows];
  for (const f of state.filters) {
    if (f.op === "eq") rows = rows.filter((r) => r[f.col] === f.val);
    if (f.op === "in") rows = rows.filter((r) => f.vals.includes(r[f.col]));
    if (f.op === "gte") rows = rows.filter((r) => r[f.col] >= f.val);
    if (f.op === "not") rows = rows.filter((r) => r[f.col] != null);
  }
  if (state.orderCol) {
    const { col, ascending } = state.orderCol;
    rows.sort((a, b) =>
      ascending === false ? (b[col] > a[col] ? 1 : -1) : (a[col] > b[col] ? 1 : -1),
    );
  }
  if (state.limit) rows = rows.slice(0, state.limit);

  if (mode === "maybeSingle") return { data: rows[0] || null, error: tbl.error };
  if (mode === "single") return { data: rows[0] || null, error: tbl.error };
  return { data: rows, count: rows.length, error: tbl.error };
}

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({
    from(table) {
      return makeQueryBuilder(table);
    },
  }),
}));

import {
  readFromLearnings,
  readFromCache,
  writeThresholdSet,
  MIN_LEARNING_SAMPLES,
  __test__ as cacheTest,
} from "../thresholdGeneratorCache";

beforeEach(() => {
  mockTables.ad_outcomes = { rows: [], error: null };
  mockTables.campaign_thresholds = { rows: [], error: null, inserts: [], updates: [] };
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── readFromLearnings ────────────────────────────────────────────────────

describe("readFromLearnings", () => {
  it("returns incomplete when bucketKey missing", async () => {
    const r = await readFromLearnings({ bucketKey: null, triggers: ["fatigue_frequency"] });
    expect(r.complete).toBe(false);
  });

  it("returns incomplete when no triggers", async () => {
    const r = await readFromLearnings({ bucketKey: "abc", triggers: [] });
    expect(r.complete).toBe(false);
  });

  it("returns null per-trigger when sample count below MIN_LEARNING_SAMPLES", async () => {
    mockTables.ad_outcomes.rows = [
      { bucket_key: "abc", trigger_fired: "fatigue_frequency", verdict: "killed", metrics_at_verdict: { frequency: 4.0 } },
      { bucket_key: "abc", trigger_fired: "fatigue_frequency", verdict: "killed", metrics_at_verdict: { frequency: 4.2 } },
    ];
    const r = await readFromLearnings({ bucketKey: "abc", triggers: ["fatigue_frequency"] });
    expect(r.complete).toBe(false);
    expect(r.thresholds.fatigue_frequency).toBeNull();
    expect(r.sample_counts.fatigue_frequency).toBe(2);
  });

  it("computes p25/p50/p75 ranges when sample count >= MIN_LEARNING_SAMPLES", async () => {
    // 5 samples for fatigue_frequency: 3.0, 3.5, 4.0, 4.5, 5.0
    mockTables.ad_outcomes.rows = [3.0, 3.5, 4.0, 4.5, 5.0].map((f) => ({
      bucket_key: "abc",
      trigger_fired: "fatigue_frequency",
      verdict: "killed",
      metrics_at_verdict: { frequency: f },
    }));
    const r = await readFromLearnings({ bucketKey: "abc", triggers: ["fatigue_frequency"] });
    expect(r.complete).toBe(true);
    expect(r.thresholds.fatigue_frequency.low).toBe(3.5);
    expect(r.thresholds.fatigue_frequency.mid).toBe(4.0);
    expect(r.thresholds.fatigue_frequency.high).toBe(4.5);
    expect(r.thresholds.fatigue_frequency.confidence).toBe("low"); // 5-9 samples
  });

  it("uses 'high' confidence at 20+ samples", async () => {
    const samples = Array.from({ length: 25 }, (_, i) => 3.0 + i * 0.1);
    mockTables.ad_outcomes.rows = samples.map((f) => ({
      bucket_key: "abc",
      trigger_fired: "fatigue_frequency",
      verdict: "killed",
      metrics_at_verdict: { frequency: f },
    }));
    const r = await readFromLearnings({ bucketKey: "abc", triggers: ["fatigue_frequency"] });
    expect(r.thresholds.fatigue_frequency.confidence).toBe("high");
  });

  it("complete is false when some triggers lack samples", async () => {
    const samples = Array.from({ length: 6 }, (_, i) => 3.0 + i * 0.2);
    mockTables.ad_outcomes.rows = samples.map((f) => ({
      bucket_key: "abc",
      trigger_fired: "fatigue_frequency",
      verdict: "killed",
      metrics_at_verdict: { frequency: f },
    }));
    const r = await readFromLearnings({
      bucketKey: "abc",
      triggers: ["fatigue_frequency", "kill_spend_multiplier"],
    });
    expect(r.complete).toBe(false);
    expect(r.thresholds.fatigue_frequency).not.toBeNull();
    expect(r.thresholds.kill_spend_multiplier).toBeNull();
  });

  it("filters to verdict in (killed, scaled) — ignores still_running/inconclusive", async () => {
    // 5 'killed' + 3 'still_running' for the same trigger
    mockTables.ad_outcomes.rows = [
      ...[3.0, 3.5, 4.0, 4.5, 5.0].map((f) => ({
        bucket_key: "abc", trigger_fired: "fatigue_frequency", verdict: "killed",
        metrics_at_verdict: { frequency: f },
      })),
      ...[1.0, 1.5, 2.0].map((f) => ({
        bucket_key: "abc", trigger_fired: "fatigue_frequency", verdict: "still_running",
        metrics_at_verdict: { frequency: f },
      })),
    ];
    const r = await readFromLearnings({ bucketKey: "abc", triggers: ["fatigue_frequency"] });
    expect(r.sample_counts.fatigue_frequency).toBe(5);
    expect(r.thresholds.fatigue_frequency.mid).toBe(4.0);
  });

  it("returns incomplete on DB error", async () => {
    mockTables.ad_outcomes.error = { message: "rls denied" };
    const r = await readFromLearnings({ bucketKey: "abc", triggers: ["fatigue_frequency"] });
    expect(r.complete).toBe(false);
  });
});

// ── readFromCache ────────────────────────────────────────────────────────

describe("readFromCache", () => {
  it("returns null when bucketKey missing", async () => {
    const r = await readFromCache({ bucketKey: null, currentIsoDate: "2026-05-22" });
    expect(r).toBeNull();
  });

  it("returns null when no rows match bucket", async () => {
    const r = await readFromCache({ bucketKey: "abc", currentIsoDate: "2026-05-22" });
    expect(r).toBeNull();
  });

  it("matches on bucket + same season", async () => {
    mockTables.campaign_thresholds.rows = [
      {
        id: "r1",
        bucket_key: "abc",
        generated_at: "2026-05-15T00:00:00Z", // Q2
        generated_by: "llm",
        thresholds: { fatigue_frequency: { mid: 4.0 } },
        llm_confidence: 0.7,
        llm_reasoning: "from plan-1",
      },
    ];
    const r = await readFromCache({ bucketKey: "abc", currentIsoDate: "2026-05-22" }); // Q2
    expect(r).not.toBeNull();
    expect(r.id).toBe("r1");
  });

  it("returns null when season differs", async () => {
    mockTables.campaign_thresholds.rows = [
      {
        id: "r1",
        bucket_key: "abc",
        generated_at: "2026-02-15T00:00:00Z", // Q1
        generated_by: "llm",
        thresholds: { fatigue_frequency: { mid: 4.0 } },
      },
    ];
    const r = await readFromCache({ bucketKey: "abc", currentIsoDate: "2026-05-22" }); // Q2
    expect(r).toBeNull();
  });

  it("filters out 'cache' and 'learnings' generated_by (only seeds from fresh LLM rows)", async () => {
    mockTables.campaign_thresholds.rows = [
      { id: "r1", bucket_key: "abc", generated_at: "2026-05-15T00:00:00Z", generated_by: "cache", thresholds: {} },
      { id: "r2", bucket_key: "abc", generated_at: "2026-05-15T00:00:00Z", generated_by: "learnings", thresholds: {} },
    ];
    const r = await readFromCache({ bucketKey: "abc", currentIsoDate: "2026-05-22" });
    expect(r).toBeNull();
  });

  it("ignores expired rows (older than TTL_DAYS)", async () => {
    mockTables.campaign_thresholds.rows = [
      {
        id: "r1",
        bucket_key: "abc",
        generated_at: "2025-01-01T00:00:00Z", // > 90 days old from current
        generated_by: "llm",
        thresholds: { fatigue_frequency: { mid: 4.0 } },
      },
    ];
    const r = await readFromCache({ bucketKey: "abc", currentIsoDate: "2026-05-22" });
    expect(r).toBeNull();
  });
});

// ── writeThresholdSet ────────────────────────────────────────────────────

describe("writeThresholdSet", () => {
  it("returns null when required args missing", async () => {
    expect(await writeThresholdSet({ planId: null })).toBeNull();
    expect(
      await writeThresholdSet({
        planId: "p", userId: null, bucketKey: "b", thresholds: {}, generatedBy: "llm",
      }),
    ).toBeNull();
  });

  it("inserts a new row with is_current=true when no predecessor exists", async () => {
    const id = await writeThresholdSet({
      planId: "plan-1",
      userId: "user-1",
      bucketKey: "abc",
      thresholds: { fatigue_frequency: { mid: 4.0 } },
      generatedBy: "llm",
      llmConfidence: 0.8,
      llmReasoning: "test",
    });
    expect(id).toBeTruthy();
    expect(mockTables.campaign_thresholds.inserts).toHaveLength(1);
    const row = mockTables.campaign_thresholds.inserts[0];
    expect(row.plan_id).toBe("plan-1");
    expect(row.user_id).toBe("user-1");
    expect(row.bucket_key).toBe("abc");
    expect(row.generated_by).toBe("llm");
    expect(row.is_current).toBe(true);
    expect(row.parent_threshold_id).toBeNull();
  });

  it("flips predecessor is_current=false and links via parent_threshold_id", async () => {
    // Seed an existing is_current row for plan-1
    mockTables.campaign_thresholds.rows = [
      { id: "old-1", plan_id: "plan-1", is_current: true },
    ];

    await writeThresholdSet({
      planId: "plan-1",
      userId: "user-1",
      bucketKey: "abc",
      thresholds: { fatigue_frequency: { mid: 4.0 } },
      generatedBy: "llm",
    });

    // Predecessor should be flipped
    expect(mockTables.campaign_thresholds.rows.find((r) => r.id === "old-1").is_current).toBe(false);

    // New row inserted with parent_threshold_id = "old-1"
    const inserted = mockTables.campaign_thresholds.inserts[0];
    expect(inserted.parent_threshold_id).toBe("old-1");
    expect(inserted.is_current).toBe(true);
  });

  it("uses provided parentThresholdId when given (cache write-through scenario)", async () => {
    await writeThresholdSet({
      planId: "plan-2",
      userId: "user-2",
      bucketKey: "abc",
      thresholds: {},
      generatedBy: "cache",
      parentThresholdId: "external-parent-1",
    });
    const inserted = mockTables.campaign_thresholds.inserts[0];
    expect(inserted.parent_threshold_id).toBe("external-parent-1");
    expect(inserted.generated_by).toBe("cache");
  });
});

// ── Internal helpers ─────────────────────────────────────────────────────

describe("_computePercentileRange", () => {
  it("computes percentiles correctly", () => {
    const range = cacheTest._computePercentileRange([1, 2, 3, 4, 5], "fatigue_frequency");
    expect(range.low).toBe(2);
    expect(range.mid).toBe(3);
    expect(range.high).toBe(4);
  });

  it("handles odd-length arrays", () => {
    const range = cacheTest._computePercentileRange([10, 20, 30], "x");
    expect(range.mid).toBe(20);
  });
});
