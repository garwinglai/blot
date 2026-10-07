import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/billing/trialStore", () => ({ getTrialRecord: vi.fn(async ({ email }) => ({ startedAt: email === "new@x.com" ? new Date().toISOString() : "2026-01-01T00:00:00Z", extraDays: 0 })) }));
const CREDITS = {
  paid: { plan: "pro", subscription_status: "active", spendable: 500 },
  broke: { plan: "pro", subscription_status: "active", spendable: 0 },
  trialing: { plan: "free", subscription_status: "inactive", spendable: 100 },
  expired: { plan: "free", subscription_status: "inactive", spendable: 100 },
};
vi.mock("@/lib/billing/credits", () => ({ getCredits: vi.fn(async (id) => CREDITS[id]) }));
import { watchedCampaignsByOwner } from "../watchedCampaigns";

// Only active agents come back from the schedules query (the code filters is_active).
const ACTIVE_AGENTS = [{ campaign_entity_id: "c-paid" }, { campaign_entity_id: "c-broke" }, { campaign_entity_id: "c-trialing" }, { campaign_entity_id: "c-expired" }];
const CAMPAIGNS = [
  { id: "c-paid", user_id: "paid", meta_campaign_id: "m-paid" },
  { id: "c-no-agent", user_id: "paid", meta_campaign_id: "m-no-agent" },
  { id: "c-broke", user_id: "broke", meta_campaign_id: "m-broke" },
  { id: "c-trialing", user_id: "trialing", meta_campaign_id: "m-trialing" },
  { id: "c-expired", user_id: "expired", meta_campaign_id: "m-expired" },
];
const EMAIL = { expired: "old@x.com", trialing: "new@x.com" };

function admin() {
  const from = (table) => {
    let ids = null;
    const q = {
      select: () => q, not: () => q, eq: () => q,
      in: (_, v) => { ids = v; return q; },
      then: (res) => res({ data: table === "campaign_schedules" ? ACTIVE_AGENTS : CAMPAIGNS.filter((c) => !ids || ids.includes(c.id)) }),
    };
    return q;
  };
  const auth = { admin: { getUserById: async (id) => ({ data: { user: { email: EMAIL[id], created_at: "2026-01-01T00:00:00Z" } } }) } };
  return { from, auth };
}

describe("watchedCampaignsByOwner", () => {
  it("watches only agents that are on, for owners who pay or are on trial and still have credits", async () => {
    const byOwner = await watchedCampaignsByOwner(admin());
    expect(byOwner.get("paid")).toEqual(["m-paid"]);
    expect(byOwner.get("trialing")).toEqual(["m-trialing"]);
    expect(byOwner.has("broke")).toBe(false);
    expect(byOwner.has("expired")).toBe(false);
  });
});
