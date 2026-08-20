import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Every Meta list read names its own effective_status set, and none of those sets
 * include ARCHIVED — archived campaigns, ad sets, and ads are things the owner already
 * removed and must not come back into any list. The one exception is the DB status
 * sync, which reads them precisely so it can mark them finished.
 *
 * Worth pinning: naming statuses is opt-in per request, so a new read that forgets the
 * filter inherits Meta's default, and a filter that adds ARCHIVED breaks the rule
 * quietly. Neither shows up as an error, only as rows appearing where they shouldn't.
 */

const requestMock = vi.fn();

vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request: requestMock }),
}));

import { getCampaigns } from "../campaigns/read";
import { getAds, getAdsByCampaign, getAdsByAccount } from "../ads/read";
import { getAdSets, getAdSetsByAccount } from "../adsets/read";
import { fetchAdLandingsByAccount } from "../ads/landingUrls";
import { activateCampaignTree } from "../campaigns/write";
import { syncMetaCampaignsToDb } from "../campaigns/syncToDb";

beforeEach(() => {
  requestMock.mockReset();
  requestMock.mockResolvedValue({ data: [] });
});

// effective_status of the call that hit `endpoint`, parsed back into an array.
function statusesFor(endpoint) {
  const call = requestMock.mock.calls.find(([url]) => url === endpoint);
  const raw = call?.[1]?.params?.effective_status;
  return raw ? JSON.parse(raw) : null;
}

describe("Meta list reads leave archived objects out", () => {
  it("getCampaigns filters, and excludes both ARCHIVED and DELETED", async () => {
    await getCampaigns("token", "act_1");
    const statuses = statusesFor("/act_1/campaigns");
    expect(statuses).toContain("ACTIVE");
    expect(statuses).not.toContain("ARCHIVED");
    expect(statuses).not.toContain("DELETED");
  });

  it("both ad set reads exclude ARCHIVED", async () => {
    await getAdSets("token", "c1", { includeInsights: false });
    expect(statusesFor("/c1/adsets")).not.toContain("ARCHIVED");

    requestMock.mockClear();
    await getAdSetsByAccount("token", "act_1");
    expect(statusesFor("/act_1/adsets")).not.toContain("ARCHIVED");
  });

  it("every ads read excludes ARCHIVED", async () => {
    await getAds("token", "as1", { includeInsights: false });
    expect(statusesFor("/as1/ads")).not.toContain("ARCHIVED");

    requestMock.mockClear();
    await getAdsByCampaign("token", "c1", { includeInsights: false });
    expect(statusesFor("/c1/ads")).not.toContain("ARCHIVED");

    requestMock.mockClear();
    await getAdsByAccount("token", "act_1");
    expect(statusesFor("/act_1/ads")).not.toContain("ARCHIVED");

    requestMock.mockClear();
    await fetchAdLandingsByAccount("token", "act_1");
    expect(statusesFor("/act_1/ads")).not.toContain("ARCHIVED");
  });

  it("still carries the statuses a live account needs, not just ACTIVE", async () => {
    await getAdsByCampaign("token", "c1", { includeInsights: false });
    const statuses = statusesFor("/c1/ads");
    // Paused, in review, and rejected ads are all part of the current account.
    expect(statuses).toEqual(expect.arrayContaining(["PAUSED", "PENDING_REVIEW", "DISAPPROVED"]));
  });

  it("an explicit status list still wins over the default", async () => {
    await getAdsByCampaign("token", "c1", { includeInsights: false, status: ["ACTIVE"] });
    expect(statusesFor("/c1/ads")).toEqual(["ACTIVE"]);
  });

  it("activateCampaignTree never reads archived children", async () => {
    await activateCampaignTree("token", "c1");
    expect(statusesFor("/c1/adsets")).not.toContain("ARCHIVED");
    expect(statusesFor("/c1/ads")).not.toContain("ARCHIVED");
  });
});

describe("The DB status sync is the one read that sees archived", () => {
  it("asks for ARCHIVED so an archived campaign can be marked completed", async () => {
    const supabase = {
      from: () => ({
        select: () => ({ eq: () => ({ in: () => ({ data: [] }) }) }),
        insert: () => ({ select: () => ({ data: [] }) }),
      }),
    };
    requestMock.mockResolvedValue({
      data: [{ id: "c1", name: "Old campaign", effective_status: "ARCHIVED" }],
    });

    await syncMetaCampaignsToDb(supabase, "user_1", "token", "act_1");
    expect(statusesFor("/act_1/campaigns")).toContain("ARCHIVED");
  });

  /**
   * ⚠️ BUT IT MUST NOT IMPORT ONE IT HAS NEVER SEEN. Reading archived campaigns
   * exists so a DB row saying "live" can be corrected. A campaign with no row at
   * all is one that is over, and importing it drops a dead campaign into the
   * owner's list as if it were theirs to manage.
   *
   * The path that produces them: reset-push clears the Meta id so a plan can be
   * pushed again, the campaign stays archived on Meta, and the next sync no
   * longer recognises it. Five appeared in a single run.
   */
  it("does not import an archived campaign it has no row for", async () => {
    const inserted = [];
    const supabase = {
      from: () => ({
        select: () => ({ eq: () => ({ in: () => ({ data: [] }) }) }),
        insert: (rows) => { inserted.push(...rows); return { select: () => ({ data: [] }) }; },
      }),
    };
    requestMock.mockResolvedValue({
      data: [
        { id: "gone", name: "Archived campaign", effective_status: "ARCHIVED" },
        { id: "live", name: "Running campaign", effective_status: "ACTIVE" },
      ],
    });

    await syncMetaCampaignsToDb(supabase, "user_1", "token", "act_1");
    expect(inserted.map((r) => r.meta_campaign_id)).toEqual(["live"]);
  });
});
