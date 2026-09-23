/**
 * This is a tenancy boundary, not a form check. The sweep runs on the admin client,
 * so an agent row carrying someone else's campaign id would have been analysed and
 * the read delivered to whoever owned the agent. Create always checked; edit did not,
 * until both were pointed at this.
 *
 * The second job is newer: it also reports whether the campaign is live YET, which decides
 * whether the caller creates an agent that runs or one that waits for go-live. "Watchable" and
 * "live" are different questions, and the tests below keep them apart.
 */
import { describe, it, expect } from "vitest";
import { findWatchableCampaign } from "../watchableCampaign";

const LIVE = { id: "c1", name: "Glow Serum", status: "live", meta_campaign_id: "120xyz" };

/**
 * A supabase stub that answers only when BOTH filters match — which is the whole
 * point. A stub that ignored `.eq("user_id")` would pass a test the real bug walks
 * straight through.
 */
function client(rows) {
  return {
    from: () => {
      const filters = {};
      const chain = {
        select: () => chain,
        eq: (col, val) => { filters[col] = val; return chain; },
        maybeSingle: async () => ({
          data: rows.find((r) => r.id === filters.id && r.user_id === filters.user_id) || null,
        }),
      };
      return chain;
    },
  };
}

const owned = [{ ...LIVE, user_id: "me" }];

describe("findWatchableCampaign", () => {
  it("accepts the caller's own live campaign, and says it is live", async () => {
    const res = await findWatchableCampaign(client(owned), "me", "c1");
    expect(res.ok).toBe(true);
    expect(res.live).toBe(true);
    expect(res.campaign.meta_campaign_id).toBe("120xyz");
  });

  it("refuses another account's campaign, as a 404", async () => {
    // Not 403: confirming that someone else's id is real is itself a small leak, so
    // it answers exactly as it would for an id that does not exist.
    const res = await findWatchableCampaign(client(owned), "someone-else", "c1");
    expect(res).toMatchObject({ ok: false, status: 404 });
    expect(res.error).toBe("That campaign doesn't exist.");
  });

  it("accepts a campaign that has not launched yet, and marks it not live", async () => {
    /**
     * ⚠️ THIS USED TO BE A REFUSAL AND THAT MADE THE FEATURE UNREACHABLE. Blot creates an agent
     * when it builds a plan, so the campaign an owner most wants watched is usually a draft.
     * Refusing those meant every manual path answered "only a campaign that's live" for every
     * campaign in the database, and deleting an agent on a draft was one-way.
     *
     * `live: false` is the caller's instruction to create it PAUSED, not a soft refusal.
     */
    for (const status of ["planning", "draft", "approved", "ready", "paused", "imported"]) {
      const res = await findWatchableCampaign(client([{ ...LIVE, status, user_id: "me" }]), "me", "c1");
      expect(res.ok).toBe(true);
      expect(res.live).toBe(false);
    }
  });

  it("refuses a campaign that has finished, because nothing can watch it again", async () => {
    // The one case where an agent really would promise a report that can never arrive.
    for (const status of ["completed", "archived"]) {
      const res = await findWatchableCampaign(client([{ ...LIVE, status, user_id: "me" }]), "me", "c1");
      expect(res).toMatchObject({ ok: false, status: 400 });
      expect(res.error).toMatch(/finished/);
    }
  });

  it("does not call a campaign live when it has no Meta id to read", async () => {
    // Live in our table but never pushed: an agent armed on this would wake every morning,
    // find nothing on Meta, and switch itself off. It waits instead.
    const unpushed = [{ ...LIVE, meta_campaign_id: null, user_id: "me" }];
    const res = await findWatchableCampaign(client(unpushed), "me", "c1");
    expect(res.ok).toBe(true);
    expect(res.live).toBe(false);
  });

  it("refuses an id that does not exist", async () => {
    expect(await findWatchableCampaign(client(owned), "me", "nope")).toMatchObject({ ok: false, status: 404 });
  });

  it("refuses a missing id without touching the database", async () => {
    const res = await findWatchableCampaign({ from: () => { throw new Error("should not query"); } }, "me", null);
    expect(res).toMatchObject({ ok: false, status: 400 });
  });
});
