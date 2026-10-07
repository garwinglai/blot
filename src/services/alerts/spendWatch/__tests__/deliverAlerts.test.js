import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/email/campaignAlerts", () => ({ maybeSendAlert: vi.fn(async () => {}) }));
import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { deliverAlerts } from "../deliverAlerts";

const NOW = Date.parse("2026-10-07T12:00:00Z");
const DAY = 86400000;

// notifications answers with `existing` on select. Inserts and updates are recorded.
function admin(existing = []) {
  const inserts = [];
  const updates = [];
  const from = () => {
    const q = {
      select: () => q, eq: () => q,
      gte: async () => ({ data: existing }),
      insert: async (row) => { inserts.push(row); return { error: null }; },
      update: (patch) => ({ eq: async (_, id) => { updates.push({ id, patch }); return { error: null }; } }),
    };
    return q;
  };
  return { client: { from }, inserts, updates };
}

const problem = { key: "stopped_spending:c1", scope: "c1", category: "performance_alerts", title: "Spring stopped spending", body: "x", campaignId: "c1", campaignName: "Spring" };
const openRow = (daysAgo, over = {}) => ({ id: "n1", created_at: new Date(NOW - daysAgo * DAY).toISOString(), metadata: { alert_key: problem.key, scope_id: "c1", ...over } });

describe("deliverAlerts", () => {
  beforeEach(() => maybeSendAlert.mockClear());

  it("a new problem rings the bell and emails once", async () => {
    const { client, inserts } = admin();
    const res = await deliverAlerts(client, "u1", [problem], new Set(["c1"]), { now: NOW });
    expect(res.sent).toBe(1);
    expect(inserts[0]).toMatchObject({ type: "alert", is_critical: true, campaign_id: "c1", metadata: { alert_key: problem.key } });
    expect(maybeSendAlert.mock.calls[0][2]).toBe("performance_alerts");
  });

  it("the same open problem next hour stays quiet", async () => {
    const { client, inserts } = admin([openRow(0.1)]);
    expect((await deliverAlerts(client, "u1", [problem], new Set(["c1"]), { now: NOW })).sent).toBe(0);
    expect(inserts).toHaveLength(0);
  });

  it("still open after a week, it reminds", async () => {
    const { client } = admin([openRow(8)]);
    expect((await deliverAlerts(client, "u1", [problem], new Set(["c1"]), { now: NOW })).sent).toBe(1);
  });

  it("a problem that went away is marked cleared, so its return emails again", async () => {
    const { client, updates } = admin([openRow(1)]);
    const res = await deliverAlerts(client, "u1", [], new Set(["c1"]), { now: NOW });
    expect(res.cleared).toBe(1);
    expect(updates[0].patch.metadata.cleared_at).toBeTruthy();

    const back = admin([openRow(0.5, { cleared_at: new Date(NOW).toISOString() })]);
    expect((await deliverAlerts(back.client, "u1", [problem], new Set(["c1"]), { now: NOW })).sent).toBe(1);
  });

  it("a narrower check only clears the kinds it looked at", async () => {
    const { client, updates } = admin([openRow(1)]);
    const res = await deliverAlerts(client, "u1", [], new Set(["c1"]), { now: NOW, clearKinds: ["not_running"] });
    expect(res.cleared).toBe(0);
    expect(updates).toHaveLength(0);
  });

  it("never clears what Meta didn't answer for this hour", async () => {
    const { client, updates } = admin([openRow(1)]);
    expect((await deliverAlerts(client, "u1", [], new Set(), { now: NOW })).cleared).toBe(0);
    expect(updates).toHaveLength(0);
  });
});
