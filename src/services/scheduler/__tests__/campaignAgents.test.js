/**
 * The behaviour these lock down is the difference between an agent that tells the
 * truth and one that promises a report it will never send. The tricky half is the
 * resume: it must bring back what Blot stopped and nothing the owner stopped.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const pauseSchedule = vi.fn().mockResolvedValue({ paused: true });
vi.mock("../pauseSchedule", () => ({ pauseSchedule }));

const { syncAgentsToCampaignStatus } = await import("../campaignAgents");

/**
 * A supabase stub that honours every filter, because the filters ARE the logic here:
 * one that ignored `.eq("paused_reason", ...)` would pass while the real thing
 * resurrected an agent its owner deliberately switched off.
 */
function client(rows) {
  const updates = [];
  const api = {
    updates,
    from: () => {
      const filters = {};
      const chain = {
        select: () => chain,
        eq: (col, val) => { filters[col] = val; return chain; },
        update: (patch) => {
          const upd = {
            eq: (col, val) => { filters[col] = val; return upd; },
            then: (resolve) => {
              updates.push({ filters: { ...filters }, patch });
              return Promise.resolve({ error: null }).then(resolve);
            },
          };
          return upd;
        },
        then: (resolve) =>
          Promise.resolve({
            data: rows.filter((r) =>
              Object.entries(filters).every(([k, v]) => r[k] === v),
            ),
          }).then(resolve),
      };
      return chain;
    },
  };
  return api;
}

const DAILY = {
  cadence: "daily", weekday: null, day_of_month: null,
  hour: 7, minute: 0, timezone: "America/Los_Angeles",
};

beforeEach(() => pauseSchedule.mockClear());

describe("syncAgentsToCampaignStatus", () => {
  it("stops the agents still running on a campaign that just paused", async () => {
    const db = client([
      { id: "s1", user_id: "u1", campaign_entity_id: "c1", is_active: true, name: "Morning" },
    ]);
    const out = await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "paused",
      campaignName: "Glow Serum", metaCampaignId: "120c",
    });

    expect(out.paused).toBe(1);
    expect(pauseSchedule).toHaveBeenCalledTimes(1);
    const [, schedule, reason, name] = pauseSchedule.mock.calls[0];
    expect(reason).toBe("campaign_not_live");
    expect(name).toBe("Glow Serum");
    // pauseSchedule points its notification at the Meta campaign, and the select that
    // found this row does not carry that id — so it has to be handed over.
    expect(schedule.meta_campaign_id).toBe("120c");
  });

  it("does not pause an agent twice", async () => {
    // The 7am run may already have caught this; the campaigns list noticing it later
    // must not send a second notification saying the same thing.
    const db = client([
      { id: "s1", user_id: "u1", campaign_entity_id: "c1", is_active: false },
    ]);
    const out = await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "paused",
    });
    expect(out.paused).toBe(0);
    expect(pauseSchedule).not.toHaveBeenCalled();
  });

  it("brings back the agents Blot stopped when the campaign goes live again", async () => {
    const db = client([
      { id: "s1", user_id: "u1", campaign_entity_id: "c1", is_active: false, paused_reason: "campaign_not_live", ...DAILY },
    ]);
    const out = await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "live",
    });

    expect(out.resumed).toBe(1);
    expect(db.updates).toHaveLength(1);
    const { patch } = db.updates[0];
    expect(patch).toMatchObject({ is_active: true, paused_reason: null });
    // ⚠️ Recomputed from now. Restoring the cleared instant would fire a report for a
    // morning that has already gone, the moment the campaign comes back.
    expect(new Date(patch.next_run_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("leaves an agent the owner paused switched off", async () => {
    // Resuming a campaign is not a request to undo the owner's own decision. A
    // hand-paused agent carries no reason, which is exactly what distinguishes it.
    const db = client([
      { id: "s1", user_id: "u1", campaign_entity_id: "c1", is_active: false, paused_reason: null, ...DAILY },
    ]);
    const out = await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "live",
    });
    expect(out.resumed).toBe(0);
    expect(db.updates).toHaveLength(0);
  });

  it("leaves an agent stopped for a different reason alone", async () => {
    // Out of credits does not become fixed by a campaign going live again.
    const db = client([
      { id: "s1", user_id: "u1", campaign_entity_id: "c1", is_active: false, paused_reason: "out_of_credits", ...DAILY },
    ]);
    expect((await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "live",
    })).resumed).toBe(0);
  });

  it("never touches another owner's agents, or another campaign's", async () => {
    const db = client([
      { id: "s1", user_id: "u2", campaign_entity_id: "c1", is_active: true },
      { id: "s2", user_id: "u1", campaign_entity_id: "c9", is_active: true },
    ]);
    const out = await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "paused",
    });
    expect(out.paused).toBe(0);
    expect(pauseSchedule).not.toHaveBeenCalled();
  });

  it("treats archived like any other stop", async () => {
    const db = client([
      { id: "s1", user_id: "u1", campaign_entity_id: "c1", is_active: true },
    ]);
    expect((await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "archived",
    })).paused).toBe(1);
  });

  it("swallows a database failure rather than failing the pause that called it", async () => {
    const broken = { from: () => { throw new Error("db down"); } };
    const out = await syncAgentsToCampaignStatus(broken, {
      userId: "u1", campaignEntityId: "c1", status: "paused",
    });
    expect(out).toEqual({ paused: 0, resumed: 0 });
  });
});
