import { describe, it, expect } from "vitest";
import {
  measurementSubject,
  aggregate,
  splitPrePost,
  classifyOutcome,
  measureActionOutcomes,
  MEASURABLE_ACTIONS,
} from "../measureActionOutcomes";

describe("measurementSubject", () => {
  it("judges a removal move on the parent campaign", () => {
    expect(measurementSubject({ action_type: "pause", campaign_id: "c1", entity_type: "adset", entity_id: "a1" }))
      .toEqual({ type: "campaign", id: "c1" });
  });

  it("judges a scale on the entity it targeted, at its grain", () => {
    expect(measurementSubject({ action_type: "scale", campaign_id: "c1", entity_type: "adset", entity_id: "a1" }))
      .toEqual({ type: "adset", id: "a1" });
  });

  it("returns null when a removal move has no parent campaign", () => {
    expect(measurementSubject({ action_type: "archive", entity_type: "adset", entity_id: "a1" })).toBeNull();
  });
});

describe("splitPrePost", () => {
  const rows = [
    { date: "2026-06-30", spend_cents: 100, conversions: 1 }, // pre
    { date: "2026-07-01", spend_cents: 100, conversions: 1 }, // action day → excluded
    { date: "2026-07-02", spend_cents: 100, conversions: 1 }, // post
    { date: "2026-07-20", spend_cents: 100, conversions: 1 }, // outside +7d window → excluded
  ];
  it("splits strictly before/after the action day and drops the action day + out-of-window", () => {
    const { pre, post } = splitPrePost(rows, "2026-07-01");
    expect(pre.map((r) => r.date)).toEqual(["2026-06-30"]);
    expect(post.map((r) => r.date)).toEqual(["2026-07-02"]);
  });
});

describe("aggregate", () => {
  it("sums money and result columns", () => {
    expect(aggregate([
      { spend_cents: 1000, conversions: 2, conversion_value_cents: 5000 },
      { spend_cents: 500, conversions: 1, conversion_value_cents: 2000 },
    ])).toEqual({ spend_cents: 1500, conversions: 3, conversion_value_cents: 7000 });
  });
});

describe("classifyOutcome", () => {
  const agg = (spend, conv) => ({ spend_cents: spend, conversions: conv, conversion_value_cents: 0 });

  it("improved when CPA falls past the material threshold", () => {
    // pre CPA $5.00 (1000/2 → 500), post CPA $3.00 (900/3 → 300) = -40%
    expect(classifyOutcome(agg(1000, 4), agg(900, 6))).toMatchObject({ outcome: "improved" });
  });

  it("worse when CPA rises past the material threshold", () => {
    // pre CPA 250, post CPA 400 = +60%
    expect(classifyOutcome(agg(1000, 4), agg(1600, 4))).toMatchObject({ outcome: "worse" });
  });

  it("flat when the CPA move is within noise", () => {
    // pre 250, post 275 = +10% (< 15%)
    expect(classifyOutcome(agg(1000, 4), agg(1100, 4))).toMatchObject({ outcome: "flat" });
  });

  it("inconclusive when either window is below the conversion floor", () => {
    expect(classifyOutcome(agg(1000, 2), agg(900, 6))).toMatchObject({ outcome: "inconclusive", cpa_change_pct: null });
  });
});

describe("measureActionOutcomes (orchestration)", () => {
  // Minimal chainable fake. decision_log query returns `dueRows`; metrics query returns
  // `metricRows`; updates are recorded so we can assert what got written.
  function mockClient({ dueRows, metricRows }) {
    const updates = [];
    const inFilters = [];
    return {
      updates,
      inFilters,
      from(table) {
        if (table === "decision_log") {
          const chain = {
            select: () => chain, eq: () => chain, is: () => chain, not: () => chain,
            in: (col, vals) => { inFilters.push({ col, vals }); return chain; },
            order: () => chain, limit: () => ({ data: dueRows, error: null }),
            update(vals) { return { eq: (_c, id) => { updates.push({ id, vals }); return { error: null }; } }; },
          };
          return chain;
        }
        // campaign_metrics_daily (batched read: select→eq→in→gte→lte)
        const chain = {
          select: () => chain, eq: () => chain, in: () => chain, gte: () => chain,
          lte: () => ({ data: metricRows, error: null }),
        };
        return chain;
      },
    };
  }

  it("skips moves that haven't settled yet", async () => {
    const now = new Date("2026-07-10T00:00:00Z");
    const client = mockClient({
      dueRows: [{ id: "d1", action_type: "scale", entity_type: "adset", entity_id: "a1", campaign_id: "c1", executed_at: "2026-07-08T00:00:00Z" }],
      metricRows: [],
    });
    const res = await measureActionOutcomes(client, "u1", now);
    expect(res.measured).toBe(0);
    expect(client.updates).toHaveLength(0);
  });

  it("waits one day past the settle window so the full post window is synced (no off-by-one)", async () => {
    // Exactly 7 days out: the last post day isn't in the ledger yet (sync lags a day) → skip.
    const at7 = mockClient({
      dueRows: [{ id: "d1", action_type: "scale", entity_type: "adset", entity_id: "a1", campaign_id: "c1", executed_at: "2026-07-03T00:00:00Z" }],
      metricRows: [],
    });
    expect((await measureActionOutcomes(at7, "u1", new Date("2026-07-10T00:00:00Z"))).measured).toBe(0);
    // 8 days out: the whole post window has landed → measure.
    const at8 = mockClient({
      dueRows: [{ id: "d1", action_type: "scale", entity_type: "adset", entity_id: "a1", campaign_id: "c1", executed_at: "2026-07-02T00:00:00Z" }],
      metricRows: [
        { date: "2026-06-29", entity_type: "adset", entity_id: "a1", spend_cents: 1000, conversions: 4, conversion_value_cents: 0 },
        { date: "2026-07-05", entity_type: "adset", entity_id: "a1", spend_cents: 600, conversions: 6, conversion_value_cents: 0 },
      ],
    });
    expect((await measureActionOutcomes(at8, "u1", new Date("2026-07-10T00:00:00Z"))).measured).toBe(1);
  });

  it("measures a settled move and writes a verdict", async () => {
    const now = new Date("2026-07-20T00:00:00Z");
    const client = mockClient({
      dueRows: [{ id: "d1", action_type: "scale", entity_type: "adset", entity_id: "a1", campaign_id: "c1", executed_at: "2026-07-05T00:00:00Z" }],
      metricRows: [
        { date: "2026-07-02", entity_type: "adset", entity_id: "a1", spend_cents: 1000, conversions: 4, conversion_value_cents: 0 }, // pre
        { date: "2026-07-08", entity_type: "adset", entity_id: "a1", spend_cents: 600, conversions: 6, conversion_value_cents: 0 },  // post → CPA 250→100
      ],
    });
    const res = await measureActionOutcomes(client, "u1", now);
    expect(res.measured).toBe(1);
    expect(client.updates[0].id).toBe("d1");
    expect(client.updates[0].vals.outcome).toBe("improved");
    expect(client.updates[0].vals.measured_at).toBeTruthy();
    expect(client.updates[0].vals.post_metrics.subject_id).toBe("a1");
  });

  it("DEFERS a move whose subject has no ledger rows yet instead of closing it as inconclusive", async () => {
    // The bug this guards: measured_at is stamped once and never revisited, so stamping a
    // move the ledger simply had no rows for froze it at "inconclusive" permanently.
    const client = mockClient({
      dueRows: [{ id: "d1", action_type: "pause", entity_type: "ad", entity_id: "ad_1", campaign_id: "c1", executed_at: "2026-07-05T00:00:00Z" }],
      metricRows: [], // nothing at this grain yet
    });
    const res = await measureActionOutcomes(client, "u1", new Date("2026-07-20T00:00:00Z"));
    expect(res.measured).toBe(0);
    expect(res.deferred).toBe(1);
    expect(client.updates).toHaveLength(0); // measured_at left NULL → a later run judges it
  });

  it("stops deferring once the data is never coming, and says why", async () => {
    const client = mockClient({
      dueRows: [{ id: "d1", action_type: "pause", entity_type: "ad", entity_id: "ad_1", campaign_id: "c1", executed_at: "2026-05-01T00:00:00Z" }],
      metricRows: [],
    });
    const res = await measureActionOutcomes(client, "u1", new Date("2026-07-20T00:00:00Z")); // ~80 days
    expect(res.measured).toBe(1);
    expect(client.updates[0].vals.outcome).toBe("inconclusive");
    expect(client.updates[0].vals.post_metrics.reason).toBe("no_metrics");
  });

  it("only selects measurable executed actions — never dismissed / resume / spend-cap", async () => {
    const client = mockClient({ dueRows: [], metricRows: [] });
    await measureActionOutcomes(client, "u1", new Date("2026-07-20T00:00:00Z"));
    const actionFilter = client.inFilters.find((f) => f.col === "action_type");
    expect(actionFilter).toBeTruthy();
    expect(actionFilter.vals).toBe(MEASURABLE_ACTIONS);
    for (const excluded of ["dismissed", "resume", "set_account_spend_cap"]) {
      expect(MEASURABLE_ACTIONS).not.toContain(excluded);
    }
    for (const included of ["scale", "pause", "archive"]) {
      expect(MEASURABLE_ACTIONS).toContain(included);
    }
  });
});
