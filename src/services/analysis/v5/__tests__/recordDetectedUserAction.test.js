import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  recordDetectedUserAction,
  inferActionEquivalent,
} from "../recordDetectedUserAction";

function makeAdmin() {
  const inserts = [];
  return {
    inserts,
    from: vi.fn(() => ({
      insert: vi.fn(async (row) => { inserts.push(row); return { error: null }; }),
    })),
  };
}

describe("inferActionEquivalent", () => {
  it("live → paused infers pause_campaign", () => {
    expect(inferActionEquivalent("live", "paused")).toBe("pause_campaign");
  });
  it("paused → live infers unpause_campaign", () => {
    expect(inferActionEquivalent("paused", "live")).toBe("unpause_campaign");
  });
  it("draft → paused infers pause_campaign (any non-paused → paused)", () => {
    expect(inferActionEquivalent("draft", "paused")).toBe("pause_campaign");
  });
  it("live → completed returns null (no obvious action equivalent)", () => {
    expect(inferActionEquivalent("live", "completed")).toBeNull();
  });
  it("draft → live returns null (Blot push, not a manual edit)", () => {
    expect(inferActionEquivalent("draft", "live")).toBeNull();
  });
});

describe("recordDetectedUserAction", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-05-01T12:00:00Z")); });

  it("writes a detected_user_action row with executed status (the change already happened)", async () => {
    const admin = makeAdmin();
    await recordDetectedUserAction(admin, {
      userId: "u1", campaignId: "c1",
      change: { oldStatus: "live", newStatus: "paused", name: "Spring" },
    });
    expect(admin.from).toHaveBeenCalledWith("lifecycle_actions");
    const row = admin.inserts[0];
    expect(row.action_type).toBe("detected_user_action");
    expect(row.status).toBe("executed");
    expect(row.entity_type).toBe("campaign");
    expect(row.entity_id).toBe("c1");
  });

  it("borrows pause_campaign cadence + suppression for live → paused", async () => {
    const admin = makeAdmin();
    await recordDetectedUserAction(admin, {
      userId: "u1", campaignId: "c1",
      change: { oldStatus: "live", newStatus: "paused" },
    });
    const row = admin.inserts[0];
    expect(row.signal_data.inferred_action_type).toBe("pause_campaign");
    expect(row.signal_data.suppress_findings_on).toEqual(["all"]);
    expect(row.meta_learning_impact).toBe("terminal");
    // pause_campaign is terminal → re_evaluation_schedule.days = [] AND
    // suppression_until = now + 30d (terminal placeholder, not the catch-all 3/7 cadence)
    expect(row.re_evaluation_schedule).toEqual({ days: [] });
    const expectedUntil = new Date("2026-05-31T12:00:00Z").toISOString();
    expect(row.suppression_until).toBe(expectedUntil);
  });

  it("borrows unpause_campaign cadence (1,3) for paused → live", async () => {
    const admin = makeAdmin();
    await recordDetectedUserAction(admin, {
      userId: "u1", campaignId: "c1",
      change: { oldStatus: "paused", newStatus: "live" },
    });
    const row = admin.inserts[0];
    expect(row.signal_data.inferred_action_type).toBe("unpause_campaign");
    expect(row.re_evaluation_schedule).toEqual({ days: [1, 3] });
    // last cadence day is 3 → suppression_until = now + 3d
    const expectedUntil = new Date("2026-05-04T12:00:00Z").toISOString();
    expect(row.suppression_until).toBe(expectedUntil);
  });

  it("falls back to detected_user_action cadence (3,7) for unknown transitions", async () => {
    const admin = makeAdmin();
    await recordDetectedUserAction(admin, {
      userId: "u1", campaignId: "c1",
      change: { oldStatus: "live", newStatus: "completed" },
    });
    const row = admin.inserts[0];
    expect(row.signal_data.inferred_action_type).toBeNull();
    expect(row.re_evaluation_schedule).toEqual({ days: [3, 7] });
    expect(row.meta_learning_impact).toBe("unknown");
  });

  it("stamps signal_data with the source + detected_change for audit", async () => {
    const admin = makeAdmin();
    await recordDetectedUserAction(admin, {
      userId: "u1", campaignId: "c1",
      change: { oldStatus: "live", newStatus: "paused", name: "Fall" },
    });
    const sd = admin.inserts[0].signal_data;
    expect(sd.source).toBe("meta_sync");
    expect(sd.detected_change).toEqual({ from: "live", to: "paused" });
    expect(sd.campaign_name).toBe("Fall");
    expect(sd.detected_at).toBe("2026-05-01T12:00:00.000Z");
  });
});
