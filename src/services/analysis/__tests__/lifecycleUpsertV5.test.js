import { describe, it, expect, vi, beforeEach } from "vitest";
import { upsertV5Findings, upsertV5Recommendations } from "../lifecycleUpsert";

function makeMockSupabase({ existing = [], insertReturn = null } = {}) {
  const calls = { update: [], insert: [], select: [] };
  const builder = (table) => {
    const ctx = { table, where: {}, op: null, payload: null };
    const b = {
      select: (cols) => { ctx.cols = cols; return b; },
      eq: (k, v) => { ctx.where[k] = v; return b; },
      in: (k, vs) => { ctx.where[k] = vs; return b; },
      update: (payload) => { ctx.op = "update"; ctx.payload = payload; calls.update.push({ ...ctx }); return b; },
      insert: (payload) => { ctx.op = "insert"; ctx.payload = payload; calls.insert.push({ ...ctx }); return b; },
      single: async () => ({ data: insertReturn, error: null }),
      then: undefined,
    };
    // Make sure await on a chain that ends with .insert(...).select(...) resolves
    b.select = (cols) => { ctx.cols = cols; calls.select.push({ ...ctx }); return Object.assign(b, { then: (fn) => fn({ data: existing, error: null }) }); };
    // Default thenable for terminal awaited calls (eq chain that doesn't end in insert/single)
    return new Proxy(b, {
      get(target, prop) {
        if (prop === "then") {
          // resolve to existing for SELECT chains that are awaited directly
          if (ctx.op === "insert") return (fn) => fn({ data: insertReturn, error: null });
          if (ctx.op === "update") return (fn) => fn({ error: null });
          return (fn) => fn({ data: existing, error: null });
        }
        return target[prop];
      },
    });
  };
  return { from: (table) => builder(table), _calls: calls };
}

describe("upsertV5Findings — stable-ID dedup via rule_key (Option A, no migration)", () => {
  it("returns [] when findings empty", async () => {
    const supa = makeMockSupabase();
    const r = await upsertV5Findings(supa, { userId: "u1", campaignId: "c1", findings: [] });
    expect(r).toEqual([]);
  });

  it("inserts a new diagnosis_results row when stable_id has no prior history", async () => {
    const finding = {
      stable_id: "v5f_aaa", branch_id: "hook_failure", severity: "warn",
      affected_stage: "hook", confidence: "high", rule_confidence_at_fire: "high",
      finding: { title: "Hook below band", summary: "video drop-off", observed_pct: 10, expected_band: { low_pct: 25 } },
      recommendations: [{ action_type: "creative_rotation", reasoning: "rotate" }],
      next_evaluation_in_hours: 72,
    };
    const supa = makeMockSupabase({ existing: [], insertReturn: { id: "row-1", rule_key: "v5f_aaa", status: "pending" } });
    const r = await upsertV5Findings(supa, { userId: "u1", campaignId: "c1", findings: [finding] });
    expect(r).toHaveLength(1);
    expect(r[0].rule_key).toBe("v5f_aaa");
    const insert = supa._calls.insert.find((c) => c.table === "diagnosis_results");
    expect(insert.payload.rule_key).toBe("v5f_aaa");
    expect(insert.payload.severity).toBe("warning"); // warn → warning
    expect(insert.payload.signal_data.branch_id).toBe("hook_failure");
    expect(insert.payload.signal_data.rule_confidence_at_fire).toBe("high");
    expect(insert.payload.signal_data.regression_of).toBeNull();
  });

  it("updates in place when an open pending row with the same stable_id already exists", async () => {
    const finding = {
      stable_id: "v5f_bbb", branch_id: "hook_failure", severity: "critical",
      affected_stage: "hook", confidence: "high",
      finding: { title: "now critical", summary: "deteriorated" },
      recommendations: [],
    };
    const supa = makeMockSupabase({ existing: [{ id: "existing-1", rule_key: "v5f_bbb", status: "pending" }] });
    const r = await upsertV5Findings(supa, { userId: "u1", campaignId: "c1", findings: [finding] });
    expect(r).toHaveLength(1);
    expect(r[0].updated).toBe(true);
    expect(r[0].id).toBe("existing-1");
    const update = supa._calls.update.find((c) => c.table === "diagnosis_results");
    expect(update.payload.severity).toBe("critical");
  });

  it("re-firing after auto_resolved sets regression_of pointing to the prior row id", async () => {
    const finding = {
      stable_id: "v5f_ccc", branch_id: "hook_failure", severity: "warn",
      affected_stage: "hook", confidence: "moderate",
      finding: { title: "back again" },
      recommendations: [],
    };
    const supa = makeMockSupabase({
      existing: [{ id: "prior-1", rule_key: "v5f_ccc", status: "auto_resolved" }],
      insertReturn: { id: "new-1", rule_key: "v5f_ccc", status: "pending" },
    });
    await upsertV5Findings(supa, { userId: "u1", campaignId: "c1", findings: [finding] });
    const insert = supa._calls.insert.find((c) => c.table === "diagnosis_results");
    expect(insert.payload.signal_data.regression_of).toBe("prior-1");
    // Prior row marked regressed
    const updateRegressed = supa._calls.update.find((c) => c.table === "diagnosis_results" && c.payload.status === "regressed");
    expect(updateRegressed).toBeTruthy();
  });
});

describe("upsertV5Recommendations — actionTypeTable cadence + Meta-safe-zone filter", () => {
  it("returns [] when no recommendations across findings", async () => {
    const supa = makeMockSupabase();
    const r = await upsertV5Recommendations(supa, { userId: "u1", campaignId: "c1", findings: [] });
    expect(r).toEqual([]);
  });

  it("writes re_evaluation_schedule + suppression_until + meta_learning_impact from actionTypeTable", async () => {
    const finding = {
      stable_id: "v5f_xxx", branch_id: "hook_failure", severity: "warn", affected_stage: "hook",
      recommendations: [{ action_type: "creative_rotation", reasoning: "rotate", entity_type: "campaign", entity_id: "c1" }],
    };
    const supa = makeMockSupabase({ insertReturn: null });
    await upsertV5Recommendations(supa, { userId: "u1", campaignId: "c1", findings: [finding] });
    const insert = supa._calls.insert.find((c) => c.table === "lifecycle_actions");
    expect(insert.payload).toHaveLength(1);
    const row = insert.payload[0];
    expect(row.action_type).toBe("creative_rotation");
    expect(row.re_evaluation_schedule.days).toEqual([3, 5, 7]);
    expect(row.suppression_until).toBeTruthy();
    expect(row.meta_learning_impact).toBe("partial reset on new ads");
    expect(row.signal_data.suppress_findings_on).toEqual(["hook", "click"]);
    expect(row.signal_data.finding_stable_id).toBe("v5f_xxx");
  });

  it("filters out reset-triggering action types per master §15 (proactive-unsafe)", async () => {
    const finding = {
      stable_id: "v5f_yyy", branch_id: "hook_failure", severity: "critical", affected_stage: "hook",
      recommendations: [
        { action_type: "creative_rotation", reasoning: "safe" },
        { action_type: "audience_edit", reasoning: "unsafe — full reset" },
        { action_type: "budget_change_over_20pct", reasoning: "unsafe — full reset" },
      ],
    };
    const supa = makeMockSupabase();
    await upsertV5Recommendations(supa, { userId: "u1", campaignId: "c1", findings: [finding] });
    const insert = supa._calls.insert.find((c) => c.table === "lifecycle_actions");
    expect(insert.payload.map((r) => r.action_type)).toEqual(["creative_rotation"]);
  });

  it("maps branch severity 'warn' to 'warning' for lifecycle_actions CHECK", async () => {
    const finding = {
      stable_id: "v5f_zzz", branch_id: "hook_failure", severity: "warn", affected_stage: "hook",
      recommendations: [{ action_type: "creative_rotation", reasoning: "rotate" }],
    };
    const supa = makeMockSupabase();
    await upsertV5Recommendations(supa, { userId: "u1", campaignId: "c1", findings: [finding] });
    const insert = supa._calls.insert.find((c) => c.table === "lifecycle_actions");
    expect(insert.payload[0].severity).toBe("warning");
  });

  it("skips unknown action types with a warn (forward-compat guard)", async () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const finding = {
      stable_id: "v5f_unk", branch_id: "hook_failure", severity: "warn", affected_stage: "hook",
      recommendations: [{ action_type: "ghost_action", reasoning: "?" }],
    };
    const supa = makeMockSupabase();
    const r = await upsertV5Recommendations(supa, { userId: "u1", campaignId: "c1", findings: [finding] });
    expect(r).toEqual([]);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
