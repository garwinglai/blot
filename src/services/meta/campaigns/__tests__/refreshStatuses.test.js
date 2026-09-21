import { describe, it, expect, vi, beforeEach } from "vitest";

const request = vi.fn();
vi.mock("@/services/integrations/meta", () => ({ createMetaClient: () => ({ request }) }));

const { refreshMetaStatuses } = await import("../refreshStatuses");

// Minimal supabase stub: `campaigns` select is chainable, `update` records.
function makeSupabase({ rows = [], integrations = [], onUpdate = () => {} }) {
  return {
    from(table) {
      if (table === "user_integrations") {
        const chain = { select: () => chain, eq: () => chain, not: () => ({ data: integrations }) };
        return chain;
      }
      return {
        select: () => ({ eq: () => ({ not: () => ({ in: () => ({ data: rows }) }) }) }),
        update: (patch) => ({ eq: () => ({ eq: () => { onUpdate(patch); return { error: null }; } }) }),
      };
    },
  };
}

const INTEGRATION = [{ access_token: "tok", ad_account_id: "act_1" }];

beforeEach(() => {
  request.mockReset();
  request.mockResolvedValue({ data: [] });
});

describe("refreshMetaStatuses", () => {
  it("corrects a row that still says live after a pause on Meta", async () => {
    const patches = [];
    request.mockResolvedValue({ data: [{ id: "m1", effective_status: "PAUSED" }] });
    const sb = makeSupabase({
      rows: [{ id: "row1", name: "Glow Serum", status: "live", meta_campaign_id: "m1" }],
      integrations: INTEGRATION,
      onUpdate: (p) => patches.push(p),
    });
    const out = await refreshMetaStatuses(sb, "u1");
    expect(out.updated).toBe(1);
    expect(patches[0].status).toBe("paused");
    // ⚠️ The change has to be REPORTED, not just written. This is the only thing in
    // Blot that notices a campaign stopped in Ads Manager, and /api/campaigns reads
    // this list to switch off the agents watching it.
    expect(out.changes).toEqual([{
      id: "row1",
      metaCampaignId: "m1",
      name: "Glow Serum",
      status: { from: "live", to: "paused" },
      rename: null,
    }]);
  });

  it("writes nothing when Meta agrees with the row", async () => {
    const patches = [];
    request.mockResolvedValue({ data: [{ id: "m1", effective_status: "ACTIVE" }] });
    const sb = makeSupabase({
      rows: [{ id: "row1", status: "live", meta_campaign_id: "m1" }],
      integrations: INTEGRATION,
      onUpdate: (p) => patches.push(p),
    });
    expect((await refreshMetaStatuses(sb, "u1")).updated).toBe(0);
    expect(patches).toHaveLength(0);
  });

  it("marks an archived campaign completed", async () => {
    const patches = [];
    request.mockResolvedValue({ data: [{ id: "m1", effective_status: "ARCHIVED" }] });
    const sb = makeSupabase({
      rows: [{ id: "row1", status: "live", meta_campaign_id: "m1" }],
      integrations: INTEGRATION,
      onUpdate: (p) => patches.push(p),
    });
    await refreshMetaStatuses(sb, "u1");
    expect(patches[0].status).toBe("completed");
  });

  // ⚠️ "I couldn't see it" and "it is finished" are different facts. Guessing
  // turns a permissions hiccup into a campaign the owner is told is over.
  it("leaves a campaign Meta did not return alone", async () => {
    const patches = [];
    request.mockResolvedValue({ data: [] });
    const sb = makeSupabase({
      rows: [{ id: "row1", status: "live", meta_campaign_id: "m1" }],
      integrations: INTEGRATION,
      onUpdate: (p) => patches.push(p),
    });
    expect((await refreshMetaStatuses(sb, "u1")).updated).toBe(0);
    expect(patches).toHaveLength(0);
  });

  // ⚠️ A list that does not load is worse than a status a minute old.
  it("fails open when Meta errors", async () => {
    request.mockImplementationOnce(() => { throw new Error("(#17) rate limit"); });
    const sb = makeSupabase({
      rows: [{ id: "row1", status: "live", meta_campaign_id: "m1" }],
      integrations: INTEGRATION,
    });
    const out = await refreshMetaStatuses(sb, "u1");
    expect(out.updated).toBe(0);
    expect(out.error).toContain("rate limit");
  });

  // ⚠️ The name is only safe to read back because a rename in Blot is pushed to Meta
  // first (PATCH /api/campaigns/[id]). Without that, this test describes a bug.
  it("picks up a campaign renamed in Ads Manager", async () => {
    const patches = [];
    request.mockResolvedValue({ data: [{ id: "m1", name: "Glow Serum - Winter", effective_status: "ACTIVE" }] });
    const sb = makeSupabase({
      rows: [{ id: "row1", name: "Glow Serum", status: "live", meta_campaign_id: "m1" }],
      integrations: INTEGRATION,
      onUpdate: (p) => patches.push(p),
    });
    const out = await refreshMetaStatuses(sb, "u1");
    expect(out.updated).toBe(1);
    expect(patches[0].name).toBe("Glow Serum - Winter");
    // ⚠️ Reported, but with no `status`, which is what stops the caller switching an
    // agent off. A rename is not a reason to stop reporting on a campaign.
    expect(patches[0].status).toBeUndefined();
    expect(out.changes[0]).toMatchObject({
      status: null,
      rename: { from: "Glow Serum", to: "Glow Serum - Winter" },
    });
  });

  it("does not wipe a name Meta did not return", async () => {
    // An absent field is "Meta told us nothing", not "the owner cleared it".
    const patches = [];
    request.mockResolvedValue({ data: [{ id: "m1", effective_status: "ACTIVE" }] });
    const sb = makeSupabase({
      rows: [{ id: "row1", name: "Glow Serum", status: "live", meta_campaign_id: "m1" }],
      integrations: INTEGRATION,
      onUpdate: (p) => patches.push(p),
    });
    expect((await refreshMetaStatuses(sb, "u1")).updated).toBe(0);
    expect(patches).toHaveLength(0);
  });

  it("writes a status move and a rename in one update", async () => {
    const patches = [];
    request.mockResolvedValue({ data: [{ id: "m1", name: "Renamed", effective_status: "PAUSED" }] });
    const sb = makeSupabase({
      rows: [{ id: "row1", name: "Old", status: "live", meta_campaign_id: "m1" }],
      integrations: INTEGRATION,
      onUpdate: (p) => patches.push(p),
    });
    const out = await refreshMetaStatuses(sb, "u1");
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({ status: "paused", name: "Renamed" });
    // The change carries the NEW name, since that is what a notification would say.
    expect(out.changes[0]).toMatchObject({
      name: "Renamed",
      status: { from: "live", to: "paused" },
      rename: { from: "Old", to: "Renamed" },
    });
  });

  it("does not call Meta when there is nothing on Meta to check", async () => {
    const sb = makeSupabase({ rows: [], integrations: INTEGRATION });
    expect((await refreshMetaStatuses(sb, "u1")).updated).toBe(0);
    expect(request).not.toHaveBeenCalled();
  });
});
