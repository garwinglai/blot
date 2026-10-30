import { describe, it, expect, vi, beforeEach } from "vitest";

const appendAuditEntry = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/ads/business/planAudit", () => ({ appendAuditEntry }));

const { recordDrift } = await import("../recordDrift");
const { lastObservedValue } = await import("../planDrift");

const DRIFT = {
  field: "bid_strategy",
  entityType: "campaign",
  entityId: "120c",
  entityName: null,
  from: "LOWEST_COST_WITHOUT_CAP",
  to: "COST_CAP",
  reason: "Bid strategy changed in Ads Manager.",
};

beforeEach(() => appendAuditEntry.mockClear());

describe("recordDrift", () => {
  it("writes the machine fields the ledger reads back, not just the prose", () => {
    // ⚠️ Dropping `field` or `to` would leave the history looking correct and silently
    // break repeat suppression, which is the failure this whole module exists to avoid.
    return recordDrift({}, { id: "plan1", audit_log: [] }, [DRIFT]).then(() => {
      const entry = appendAuditEntry.mock.calls[0][2];
      expect(entry).toMatchObject({
        action: "drift_detected",
        by: "meta",
        field: "bid_strategy",
        entity_id: "120c",
        from: "LOWEST_COST_WITHOUT_CAP",
        to: "COST_CAP",
      });
    });
  });

  // A first sighting, or a value Blot's own edit produced: Blot's note, never an Ads Manager change.
  it("writes a baseline as Blot's silent note, read back as the next run's before", async () => {
    const planRow = { id: "plan1", audit_log: [] };
    await recordDrift({}, planRow, [{ kind: "baseline", field: "placement_mode", entityType: "adset", entityId: "as1", entityName: "Broad", from: null, to: "manual", reason: null }]);
    const entry = appendAuditEntry.mock.calls[0][2];
    expect(entry).toMatchObject({ action: "drift_baseline", by: "blot", field: "placement_mode", entity_id: "as1", to: "manual" });
    expect(entry).not.toHaveProperty("reason");
    expect(lastObservedValue(planRow.audit_log, "placement_mode", "as1")).toBe("manual");
  });

  it("updates the in-memory log so the ledger is correct within one run", async () => {
    const planRow = { id: "plan1", audit_log: [] };
    await recordDrift({}, planRow, [DRIFT]);
    expect(lastObservedValue(planRow.audit_log, "bid_strategy", "120c")).toBe("COST_CAP");
  });

  it("records several changes from one analysis", async () => {
    const planRow = { id: "plan1", audit_log: [] };
    const out = await recordDrift({}, planRow, [
      DRIFT,
      { ...DRIFT, entityType: "adset", entityId: "as1", to: "LOWEST_COST_WITH_BID_CAP" },
    ]);
    expect(out.recorded).toBe(2);
    expect(lastObservedValue(planRow.audit_log, "bid_strategy", "as1")).toBe("LOWEST_COST_WITH_BID_CAP");
  });

  it("does nothing without a plan or without drift", async () => {
    expect(await recordDrift({}, null, [DRIFT])).toEqual({ recorded: 0 });
    expect(await recordDrift({}, { id: "plan1" }, [])).toEqual({ recorded: 0 });
    expect(appendAuditEntry).not.toHaveBeenCalled();
  });

  it("does not count, or remember, an entry that failed to save", async () => {
    // Remembering an unsaved value would suppress the report forever on a change that
    // was never written down.
    appendAuditEntry.mockRejectedValueOnce(new Error("rpc down"));
    const planRow = { id: "plan1", audit_log: [] };
    const out = await recordDrift({}, planRow, [DRIFT]);
    expect(out.recorded).toBe(0);
    expect(planRow.audit_log).toEqual([]);
  });
});
