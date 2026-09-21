/**
 * This is a tenancy boundary, not a form check. The sweep runs on the admin client,
 * so an agent row carrying someone else's campaign id would have been analysed and
 * the read delivered to whoever owned the agent. Create always checked; edit did not,
 * until both were pointed at this.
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
  it("accepts the caller's own live campaign", async () => {
    const res = await findWatchableCampaign(client(owned), "me", "c1");
    expect(res.ok).toBe(true);
    expect(res.campaign.meta_campaign_id).toBe("120xyz");
  });

  it("refuses another account's campaign, as a 404", async () => {
    // Not 403: confirming that someone else's id is real is itself a small leak, so
    // it answers exactly as it would for an id that does not exist.
    const res = await findWatchableCampaign(client(owned), "someone-else", "c1");
    expect(res).toMatchObject({ ok: false, status: 404 });
    expect(res.error).toBe("That campaign doesn't exist.");
  });

  it("refuses a campaign that isn't live, and says why", async () => {
    const paused = [{ ...LIVE, status: "paused", user_id: "me" }];
    const res = await findWatchableCampaign(client(paused), "me", "c1");
    expect(res).toMatchObject({ ok: false, status: 400 });
    expect(res.error).toMatch(/live on Meta/);
  });

  it("refuses a campaign that was never pushed", async () => {
    // Live in our table but no Meta id: nothing to read, so nothing to report on.
    const unpushed = [{ ...LIVE, meta_campaign_id: null, user_id: "me" }];
    expect((await findWatchableCampaign(client(unpushed), "me", "c1")).ok).toBe(false);
  });

  it("refuses an id that does not exist", async () => {
    expect(await findWatchableCampaign(client(owned), "me", "nope")).toMatchObject({ ok: false, status: 404 });
  });

  it("refuses a missing id without touching the database", async () => {
    const res = await findWatchableCampaign({ from: () => { throw new Error("should not query"); } }, "me", null);
    expect(res).toMatchObject({ ok: false, status: 400 });
  });
});
