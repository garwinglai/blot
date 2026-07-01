import { describe, it, expect } from "vitest";
import { assembleCampaignsOverview } from "../assembleCampaignsOverview";

// Stub supabase: campaigns query resolves `campaignsRows`; the health query (second .from call)
// resolves `healthRows`. Each chain terminates on .limit() (campaigns) or .order() (health).
function stub({ campaignsRows = [], campaignsError = null, healthRows = [] } = {}) {
  let call = 0;
  return {
    from() {
      call += 1;
      const isCampaigns = call === 1;
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        in() { return chain; },
        order() {
          // Health query ends on .order(); campaigns ends on .limit().
          return isCampaigns ? chain : Promise.resolve({ data: healthRows, error: null });
        },
        limit() { return Promise.resolve({ data: campaignsRows, error: campaignsError }); },
      };
      return chain;
    },
  };
}

describe("assembleCampaignsOverview", () => {
  it("empty-states when there are no campaigns", async () => {
    const out = await assembleCampaignsOverview(stub({ campaignsRows: [] }), "u1");
    expect(out).toContain("CAMPAIGNS PANEL OPEN");
    expect(out).toContain("no campaigns yet");
  });

  it("returns '' on a campaigns query error", async () => {
    const out = await assembleCampaignsOverview(stub({ campaignsError: { message: "boom" } }), "u1");
    expect(out).toBe("");
  });

  it("counts by status, splits on-Meta vs Blot plans, and shows verdicts", async () => {
    const campaignsRows = [
      { id: "e1", name: "Glow Scale", status: "live", source: "blot", meta_campaign_id: "111", created_at: "2026-06-30" },
      { id: "e2", name: "Winter Bundle", status: "paused", source: "imported", meta_campaign_id: "222", created_at: "2026-06-29" },
      { id: "e3", name: "Spring Draft", status: "planning", source: "blot", meta_campaign_id: null, created_at: "2026-06-28" },
    ];
    const healthRows = [
      { campaign_id: "111", composite_health: "watch", computed_at: "2026-06-30T10:00:00Z", headline: "Profitable but slipping." },
      // two rows for 222 → newest (later computed_at) must win
      { campaign_id: "222", composite_health: "good", computed_at: "2026-06-30T09:00:00Z", headline: "Latest read." },
      { campaign_id: "222", composite_health: "bad", computed_at: "2026-06-01T09:00:00Z", headline: "Stale read." },
    ];
    const out = await assembleCampaignsOverview(stub({ campaignsRows, healthRows }), "u1");

    expect(out).toContain("2 campaigns on Meta");
    expect(out).toContain("1 live");
    expect(out).toContain("1 paused");
    expect(out).toContain("1 Blot plan still in progress"); // e3 is off-Meta
    expect(out).toContain('"Glow Scale" [watch] — Profitable but slipping.');
    expect(out).toContain("Latest read."); // newest 222 row
    expect(out).not.toContain("Stale read."); // older row deduped out
  });

  it("lists on-Meta campaigns that have no analysis yet", async () => {
    const campaignsRows = [
      { id: "e1", name: "Fresh Launch", status: "live", source: "blot", meta_campaign_id: "111", created_at: "2026-06-30" },
    ];
    const out = await assembleCampaignsOverview(stub({ campaignsRows, healthRows: [] }), "u1");
    expect(out).toContain("not analyzed yet");
    expect(out).toContain('"Fresh Launch"');
  });
});
