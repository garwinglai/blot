import { describe, it, expect } from "vitest";
import { assemblePlansOverview } from "../assemblePlansOverview";

// Stub supabase: first .from() (campaigns) ends on .limit(); second .from() (campaign_plans) ends
// on .not(). .neq() is part of the campaigns chain.
function stub({ campaignsRows = [], campaignsError = null, planRows = [] } = {}) {
  let call = 0;
  return {
    from() {
      call += 1;
      const isCampaigns = call === 1;
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        neq() { return chain; },
        order() { return chain; },
        limit() { return Promise.resolve({ data: campaignsRows, error: campaignsError }); },
        not() { return Promise.resolve({ data: planRows, error: null }); },
      };
      return chain;
    },
  };
}

describe("assemblePlansOverview", () => {
  it("empty-states when there are no plans", async () => {
    const out = await assemblePlansOverview(stub({ campaignsRows: [] }), "u1");
    expect(out).toContain("PLANS PANEL OPEN");
    expect(out).toContain("hasn't built any plans yet");
  });

  it("returns '' on a query error", async () => {
    const out = await assemblePlansOverview(stub({ campaignsError: { message: "boom" } }), "u1");
    expect(out).toBe("");
  });

  it("counts by lifecycle status and lists plans most-recently-edited first", async () => {
    const campaignsRows = [
      { id: "e1", name: "Old Draft", status: "planning", source: "blot", created_at: "2026-06-01", updated_at: "2026-06-01" },
      { id: "e2", name: "Live Winner", status: "live", source: "blot", created_at: "2026-06-10", updated_at: "2026-06-10" },
    ];
    // e1 was edited AFTER e2 (plan-content edit), so it must sort first despite older created_at.
    const planRows = [
      { campaign_entity_id: "e1", updated_at: "2026-06-30T12:00:00Z" },
      { campaign_entity_id: "e2", updated_at: "2026-06-11T12:00:00Z" },
    ];
    const out = await assemblePlansOverview(stub({ campaignsRows, planRows }), "u1");

    expect(out).toContain("2 Blot-built plans");
    expect(out).toContain("1 in planning");
    expect(out).toContain("1 live");
    // Recency: Old Draft (edited 6/30) appears before Live Winner (edited 6/11).
    const iOld = out.indexOf("Old Draft");
    const iLive = out.indexOf("Live Winner");
    expect(iOld).toBeGreaterThan(-1);
    expect(iLive).toBeGreaterThan(iOld);
    expect(out).toContain('"Old Draft" [in planning]');
  });
});
