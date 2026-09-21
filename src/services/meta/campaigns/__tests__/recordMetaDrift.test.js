import { describe, it, expect, vi, beforeEach } from "vitest";

const appendAuditEntry = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/ads/business/planAudit", () => ({ appendAuditEntry }));

const { recordMetaDrift } = await import("../recordMetaDrift");

function client(plan = { id: "plan1" }) {
  return {
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: plan }),
      };
      return chain;
    },
  };
}

const PAUSED = { id: "c1", metaCampaignId: "120c", status: { from: "live", to: "paused" }, rename: null };

beforeEach(() => appendAuditEntry.mockClear());

describe("recordMetaDrift", () => {
  it("records a pause made in Ads Manager, against Ads Manager", async () => {
    const out = await recordMetaDrift(client(), { userId: "u1", change: PAUSED });
    expect(out.recorded).toBe(1);
    const entry = appendAuditEntry.mock.calls[0][2];
    // ⚠️ `by: "meta"` is what puts "Ads Manager" on the row instead of "Blot".
    expect(entry).toMatchObject({ by: "meta", action: "status_changed_externally", entity_id: "120c" });
    expect(entry.reason).toContain("paused in Ads Manager");
  });

  it("records a rename with both names", async () => {
    await recordMetaDrift(client(), {
      userId: "u1",
      change: { id: "c1", metaCampaignId: "120c", status: null, rename: { from: "Old", to: "New" } },
    });
    const entry = appendAuditEntry.mock.calls[0][2];
    expect(entry.action).toBe("renamed_externally");
    expect(entry.reason).toBe('Renamed in Ads Manager from "Old" to "New".');
  });

  it("writes both entries when a campaign was renamed and stopped at once", async () => {
    const out = await recordMetaDrift(client(), {
      userId: "u1",
      change: { id: "c1", metaCampaignId: "120c", status: { from: "live", to: "paused" }, rename: { from: "Old", to: "New" } },
    });
    expect(out.recorded).toBe(2);
  });

  it("writes nothing for an imported campaign, which has no plan", async () => {
    // Not an error: there is no record of intent to be out of step with.
    const out = await recordMetaDrift(client(null), { userId: "u1", change: PAUSED });
    expect(out.recorded).toBe(0);
    expect(appendAuditEntry).not.toHaveBeenCalled();
  });

  it("writes nothing when nothing moved", async () => {
    const out = await recordMetaDrift(client(), {
      userId: "u1", change: { id: "c1", metaCampaignId: "120c", status: null, rename: null },
    });
    expect(out.recorded).toBe(0);
  });

  it("swallows a failure rather than costing the caller its campaigns list", async () => {
    const broken = { from: () => { throw new Error("db down"); } };
    expect(await recordMetaDrift(broken, { userId: "u1", change: PAUSED })).toEqual({ recorded: 0 });
  });
});
