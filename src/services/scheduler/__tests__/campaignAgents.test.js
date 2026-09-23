/**
 * The behaviour these lock down is the difference between an agent that tells the
 * truth and one that promises a report it will never send. The tricky half is the
 * resume: it must bring back what Blot stopped and nothing the owner stopped.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const pauseSchedule = vi.fn().mockResolvedValue({ paused: true });
vi.mock("../pauseSchedule", () => ({ pauseSchedule }));

const { syncAgentsToCampaignStatus } = await import("../campaignAgents");
const { AUTO_PAUSED_REASON, DEFAULT_AGENT_CADENCE, DEFAULT_AGENT_HOUR, DEFAULT_AGENT_MINUTE } =
  await import("@/lib/scheduler/agentDefaults");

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
  it("arms one last read on a campaign that actually ran, instead of stopping it dead", async () => {
    /**
     * ⚠️ THE LESSON IS LOST IF THE AGENT STOPS FIRST. A campaign's final economics are written
     * into product_learnings from a READ, and that read needs live Meta data, so an agent
     * switched off the instant the campaign stops means a finished campaign teaches the next
     * plan nothing. It is armed due-now instead, and runSchedule pauses it once the read is in.
     */
    const db = client([
      { id: "s1", user_id: "u1", campaign_entity_id: "c1", is_active: true, name: "Morning" },
    ]);
    const out = await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "paused",
      campaignName: "Glow Serum", metaCampaignId: "120c",
    });

    expect(out.paused).toBe(1);
    // Nothing has been switched off yet, so nothing is announced yet.
    expect(pauseSchedule).not.toHaveBeenCalled();
    expect(db.updates).toHaveLength(1);
    const { patch } = db.updates[0];
    // Due NOW, not at tomorrow's hour: the sweep runs every five minutes and the owner is
    // looking at a campaign they just stopped.
    expect(new Date(patch.next_run_at).getTime()).toBeLessThanOrEqual(Date.now());
    // Still active, because the sweep only ever claims active rows.
    expect(patch.is_active).toBeUndefined();
  });

  it("stops an agent dead when its campaign never reached Meta", async () => {
    // Nothing was ever delivered, so there is no final read to take and nothing to learn.
    const db = client([
      { id: "s1", user_id: "u1", campaign_entity_id: "c1", is_active: true, name: "Morning" },
    ]);
    const out = await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "paused",
      campaignName: "Draft campaign", metaCampaignId: null,
    });

    expect(out.paused).toBe(1);
    expect(pauseSchedule).toHaveBeenCalledTimes(1);
    const [, , reason, name] = pauseSchedule.mock.calls[0];
    expect(reason).toBe("campaign_not_live");
    expect(name).toBe("Draft campaign");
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

  it("turns on the agent Blot created at plan build, the first time the campaign goes live", async () => {
    /**
     * ⚠️ THE SEAM THE AUTO-AGENT FEATURE RESTS ON, AND THE REASON IT NEEDED NO NEW CODE.
     * `createDefaultAgent` writes a row for a campaign that is still `planning`: switched off,
     * no next run, stamped with this reason. Nothing else activates it. If this stopped
     * matching, every plan would ship with an agent that never turned on, on the one morning
     * it was meant to start, and no test elsewhere would notice.
     *
     * So the row here is built from the same constants the service writes, not from literals.
     */
    const asCreatedAtPlanBuild = {
      id: "s1", user_id: "u1", campaign_entity_id: "c1",
      cadence: DEFAULT_AGENT_CADENCE, weekday: null, day_of_month: null,
      hour: DEFAULT_AGENT_HOUR, minute: DEFAULT_AGENT_MINUTE,
      timezone: "America/Los_Angeles",
      is_active: false,
      paused_reason: AUTO_PAUSED_REASON,
      next_run_at: null,
    };
    const db = client([asCreatedAtPlanBuild]);
    const out = await syncAgentsToCampaignStatus(db, {
      userId: "u1", campaignEntityId: "c1", status: "live",
    });

    expect(out.resumed).toBe(1);
    const { patch } = db.updates[0];
    expect(patch).toMatchObject({ is_active: true, paused_reason: null });
    // It gets a real next run only now, computed from launch rather than from plan build.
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
