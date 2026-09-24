/**
 * POST /api/schedules — what an agent looks like the moment it is created.
 *
 * ⚠️ THE ROUTE USED TO REFUSE ANY CAMPAIGN THAT WAS NOT ALREADY LIVE, and that quietly made
 * the whole feature unreachable. Blot creates an agent when it BUILDS a plan, so the campaign
 * an owner most wants watched is a draft. With nothing live in the database, every manual path
 * (the plan footer's set-up, Settings > Auto Agent) answered "Blot can only watch a campaign
 * that's live on Meta", and deleting an agent on a draft was a one-way door.
 *
 * So the two cases below are the fix, and the second one is the one to protect: an agent on a
 * campaign that has not launched must be stored OFF, with no next run, carrying the marker that
 * go-live resumes on — byte-identical to what `createDefaultAgent` writes at plan build.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = { campaign: null, inserted: null, existing: [] };

vi.mock("@/lib/utils/withAuth", () => ({
  getAuthUser: async () => ({
    user: { id: "u1" },
    error: null,
    supabase: {
      from(table) {
        if (table === "campaigns") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({ maybeSingle: async () => ({ data: state.campaign }) }),
              }),
            }),
          };
        }
        // campaign_schedules: the one-per-campaign read, then the insert.
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({ limit: async () => ({ data: state.existing }) }),
            }),
          }),
          insert: (row) => {
            state.inserted = row;
            return { select: () => ({ single: async () => ({ data: { id: "s1", ...row }, error: null }) }) };
          },
        };
      },
    },
  }),
}));

const { POST } = await import("../route");
const { AUTO_PAUSED_REASON } = await import("@/lib/scheduler/agentDefaults");

const body = {
  name: "Morning check",
  campaign_entity_id: "c1",
  cadence: "daily",
  hour: 8,
  minute: 0,
  timezone: "America/Los_Angeles",
};

const post = (over = {}) =>
  POST({ json: async () => ({ ...body, ...over }) });

beforeEach(() => { state.inserted = null; state.existing = []; });

describe("POST /api/schedules", () => {
  /**
   * ⚠️ TWO AGENTS ON ONE CAMPAIGN IS TWO CHARGES EVERY MORNING. The footer chip finds the
   * existing agent and edits it, so the duplicate never came from there — it came from
   * Settings' campaign picker, which has no idea what is already watched. Nothing downstream
   * would notice: the sweep claims both rows and each one buys its own read.
   */
  it("refuses a second agent on a campaign that already has one", async () => {
    state.campaign = { id: "c1", name: "Glow", status: "live", meta_campaign_id: "120xyz" };
    state.existing = [{ id: "already-there" }];
    const res = await post();
    expect(res.status).toBe(409);
    expect(state.inserted).toBeNull();
  });

  it("arms an agent on a live campaign, with a real next run", async () => {
    state.campaign = { id: "c1", name: "Glow", status: "live", meta_campaign_id: "120xyz" };
    const res = await post();
    expect(res.status).toBe(201);
    expect(state.inserted.is_active).toBe(true);
    expect(state.inserted.paused_reason).toBeNull();
    expect(new Date(state.inserted.next_run_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("parks an agent on a campaign that has not launched, instead of refusing it", async () => {
    for (const status of ["planning", "draft", "paused"]) {
      state.campaign = { id: "c1", name: "Glow", status, meta_campaign_id: null };
      const res = await post();
      expect(res.status).toBe(201);
      // The three fields that make go-live able to start it, and that keep the sweep away
      // from a campaign with nothing to read.
      expect(state.inserted.is_active).toBe(false);
      expect(state.inserted.paused_reason).toBe(AUTO_PAUSED_REASON);
      expect(state.inserted.next_run_at).toBeNull();
    }
  });

  it("still refuses a campaign that has finished, since nothing can watch it again", async () => {
    state.campaign = { id: "c1", name: "Glow", status: "completed", meta_campaign_id: "120xyz" };
    const res = await post();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/finished/);
    expect(state.inserted).toBeNull();
  });

  it("still answers 404 for a campaign that is not the caller's", async () => {
    // The tenancy boundary is untouched by the rule change above. 404 not 403, because
    // confirming someone else's id is real is itself a small leak.
    state.campaign = null;
    const res = await post();
    expect(res.status).toBe(404);
    expect(state.inserted).toBeNull();
  });

  it("never takes is_active or next_run_at from the client", async () => {
    // Both are server-decided: they follow from whether the campaign is live, and a client
    // that could set next_run_at could make a schedule fire as often as it liked.
    state.campaign = { id: "c1", name: "Glow", status: "planning", meta_campaign_id: null };
    await post({ is_active: true, next_run_at: new Date().toISOString(), paused_reason: null });
    expect(state.inserted.is_active).toBe(false);
    expect(state.inserted.next_run_at).toBeNull();
    expect(state.inserted.paused_reason).toBe(AUTO_PAUSED_REASON);
  });
});
