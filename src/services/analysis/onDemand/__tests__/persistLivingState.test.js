import { describe, it, expect, vi } from "vitest";
import { persistLivingState } from "../persistLivingState";

const RUN_AT = "2026-07-08T12:00:00.000Z";

// Minimal Supabase update stub: records the payload, returns { error: null }.
function makeClient({ updateError = null } = {}) {
  const calls = { update: null, updateEq: null, rpc: [] };
  const client = {
    from: () => ({
      update: (payload) => {
        calls.update = payload;
        return { eq: (col, val) => { calls.updateEq = { col, val }; return Promise.resolve({ error: updateError }); } };
      },
    }),
    rpc: (name, args) => { calls.rpc.push({ name, args }); return Promise.resolve({ error: null }); },
  };
  return { client, calls };
}

describe("persistLivingState", () => {
  it("no-ops without a plan row or an update", async () => {
    const { client } = makeClient();
    expect(await persistLivingState({ adminClient: client, planRow: null, planUpdate: { thesis_status: "holding" }, runAt: RUN_AT }))
      .toEqual({ written: false, reason: "no_plan_row" });
    expect(await persistLivingState({ adminClient: client, planRow: { id: "p1", plan_data: {} }, planUpdate: null, runAt: RUN_AT }))
      .toEqual({ written: false, reason: "no_update" });
  });

  it("no-ops when the update carries nothing worth writing", async () => {
    const { client, calls } = makeClient();
    const r = await persistLivingState({
      adminClient: client,
      planRow: { id: "p1", plan_data: {}, version: 1 },
      planUpdate: { thesis_status: "bogus", decided: [], watching_for: [] },
      runAt: RUN_AT,
    });
    expect(r).toEqual({ written: false, reason: "noop" });
    expect(calls.update).toBeNull(); // never hit the DB
  });

  it("writes plan_data + last_analyzed_at, bumps version + audits on a thesis change", async () => {
    const { client, calls } = makeClient();
    const r = await persistLivingState({
      adminClient: client,
      planRow: { id: "p1", plan_data: { objective: "OUTCOME_SALES" }, version: 2 },
      planUpdate: { thesis_status: "at_risk", phase: "reading", decided: ["Killed the eco angle"], watching_for: [{ watch: "CPA > $50 for 2 days", decision: "kill" }] },
      runAt: RUN_AT,
    });
    expect(r.written).toBe(true);
    expect(r.bumped).toBe(true);
    // plan_data carries the new living_state + preserves siblings
    expect(calls.update.plan_data.objective).toBe("OUTCOME_SALES");
    expect(calls.update.plan_data.living_state.thesis_status).toBe("at_risk");
    expect(calls.update.last_analyzed_at).toBe(RUN_AT);
    expect(calls.update.version).toBe(3); // bumped from 2
    expect(calls.updateEq).toEqual({ col: "id", val: "p1" });
    // audit RPC fired as a version_bump
    expect(calls.rpc[0].name).toBe("append_plan_audit_entry");
    expect(calls.rpc[0].args.p_entry.action).toBe("version_bump");
  });

  it("does not bump version on a routine watch-list refresh (no new decision, same thesis)", async () => {
    const { client, calls } = makeClient();
    const priorPlan = {
      objective: "OUTCOME_SALES",
      living_state: { thesis_status: "holding", decided: [{ decision: "a" }], watching_for: [{ watch: "old", decision: "" }], analysis_count: 1 },
    };
    const r = await persistLivingState({
      adminClient: client,
      planRow: { id: "p1", plan_data: priorPlan, version: 4 },
      planUpdate: { thesis_status: "holding", watching_for: [{ watch: "new watch", decision: "hold" }] },
      runAt: RUN_AT,
    });
    expect(r.written).toBe(true);
    expect(r.bumped).toBe(false);
    expect(calls.update.version).toBeUndefined(); // no bump payload
    expect(calls.rpc[0].args.p_entry.action).toBe("living_state_updated");
  });

  it("reports written:false on a DB error without throwing", async () => {
    const { client } = makeClient({ updateError: { message: "boom" } });
    const r = await persistLivingState({
      adminClient: client,
      planRow: { id: "p1", plan_data: {}, version: 1 },
      planUpdate: { thesis_status: "holding", decided: ["x"] },
      runAt: RUN_AT,
    });
    expect(r).toEqual({ written: false, reason: "db_error" });
  });
});
