import { describe, it, expect, vi } from "vitest";
import { recomputePlanCheckpointsForAction } from "../recomputePlanCheckpoints";

vi.mock("@/lib/ads/business/planAudit", () => ({
  appendAuditEntry: vi.fn(async () => null),
}));

const PLAN = { id: "plan-1", user_id: "u", campaign_id: "c1" };

function makeAdmin({ existingAnchors = [], futureCheckpoints = [], inserted = [{ id: "cp1", checkpoint_day: 3 }] }) {
  const calls = { update: [], insert: [] };
  return {
    _calls: calls,
    from(table) {
      if (table === "plan_checkpoints") {
        const builder = {
          _selectFields: null,
          select(fields) { builder._selectFields = fields; return builder; },
          eq() { return builder; },
          gt() { return builder; },
          in(_col, ids) { builder._inIds = ids; return Promise.resolve({ data: null, error: null }); },
          async limit() {
            return { data: existingAnchors, error: null };
          },
          async then(resolve) { resolve({ data: futureCheckpoints, error: null }); },
          insert(rows) {
            calls.insert.push(rows);
            return {
              select: () => Promise.resolve({ data: inserted, error: null }),
            };
          },
          update(payload) {
            calls.update.push(payload);
            return {
              in(_col, ids) {
                calls.update[calls.update.length - 1].ids = ids;
                return Promise.resolve({ error: null });
              },
            };
          },
        };
        return builder;
      }
      return {};
    },
  };
}

describe("recomputePlanCheckpointsForAction — Class A (master §14)", () => {
  it("idempotency — skips when already anchored", async () => {
    const admin = makeAdmin({ existingAnchors: [{ id: "cp-existing" }] });
    const r = await recomputePlanCheckpointsForAction(admin, {
      plan: PLAN,
      action: { id: "a1", action_type: "creative_rotation" },
    });
    expect(r).toEqual({ skipped: true, reason: "already_anchored" });
    expect(admin._calls.insert).toEqual([]);
  });

  it("skips when action_type has no cadence in actionTypeTable", async () => {
    const admin = makeAdmin({});
    const r = await recomputePlanCheckpointsForAction(admin, {
      plan: PLAN,
      action: { id: "a1", action_type: "pause_campaign" }, // terminal: no reEvaluateAtDays
    });
    expect(r.skipped).toBe(true);
    expect(r.reason).toBe("no_cadence");
  });

  it("marks future checkpoints superseded + inserts new anchored rows", async () => {
    const admin = makeAdmin({
      futureCheckpoints: [{ id: "old-cp-1" }, { id: "old-cp-2" }],
      inserted: [{ id: "new-1", checkpoint_day: 3 }, { id: "new-2", checkpoint_day: 5 }, { id: "new-3", checkpoint_day: 7 }],
    });
    const r = await recomputePlanCheckpointsForAction(admin, {
      plan: PLAN,
      action: { id: "a1", action_type: "creative_rotation", signal_data: { branch_id: "hook_failure" } },
    });
    expect(r.inserted).toBe(3);
    expect(r.superseded).toBe(2);
    expect(admin._calls.update[0]).toMatchObject({ status: "superseded", ids: ["old-cp-1", "old-cp-2"] });
    expect(admin._calls.insert[0]).toHaveLength(3);
    expect(admin._calls.insert[0][0].anchored_to_action_id).toBe("a1");
    expect(admin._calls.insert[0][0].supersedes).toEqual(["old-cp-1", "old-cp-2"]);
    expect(admin._calls.insert[0][0].projected_state.action_type).toBe("creative_rotation");
  });
});
