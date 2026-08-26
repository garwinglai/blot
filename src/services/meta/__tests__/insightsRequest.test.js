/**
 * The insights REQUEST contract: what we ask Meta for, and how much of the answer
 * we actually read back.
 *
 * Both invariants here were live bugs. Meta omits id fields unless you name them, and
 * the campaign level never named campaign_id — so every campaign-grain row came back
 * unidentifiable and its batch was rejected on a NOT NULL column. Separately, insights
 * were read one page deep with no limit; Meta's default page is 25 and rows come back
 * date-ascending, so a truncated read silently drops the NEWEST days.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const requestSpy = vi.fn();
vi.mock("@/services/integrations/meta/oauth", () => ({
  createMetaClient: () => ({ request: requestSpy }),
}));

import { getDailyInsights, getInsightsWithBreakdowns } from "../insights";

const onePage = (rows) => ({ data: rows, paging: { cursors: { after: "cur" } } });

beforeEach(() => requestSpy.mockReset());

describe("field selection per level", () => {
  it("requests campaign_id at campaign level", async () => {
    requestSpy.mockResolvedValue(onePage([]));
    await getDailyInsights("tok", "act_1", { level: "campaign", datePreset: "last_7d" });

    const { params } = requestSpy.mock.calls[0][1];
    expect(params.fields).toContain("campaign_id");
    expect(params.level).toBe("campaign");
  });

  it("requests campaign_id at ad-set and ad level too, so rows join back to a campaign", async () => {
    requestSpy.mockResolvedValue(onePage([]));

    await getDailyInsights("tok", "act_1", { level: "adset" });
    expect(requestSpy.mock.calls[0][1].params.fields).toContain("adset_id");
    expect(requestSpy.mock.calls[0][1].params.fields).toContain("campaign_id");

    requestSpy.mockClear();
    await getDailyInsights("tok", "act_1", { level: "ad" });
    expect(requestSpy.mock.calls[0][1].params.fields).toContain("ad_id");
    expect(requestSpy.mock.calls[0][1].params.fields).toContain("campaign_id");
  });

  it("leaves an explicit fields list alone", async () => {
    requestSpy.mockResolvedValue(onePage([]));
    await getInsightsWithBreakdowns("tok", "act_1", { level: "campaign", fields: "spend" });
    expect(requestSpy.mock.calls[0][1].params.fields).toBe("spend");
  });
});

describe("pagination", () => {
  it("follows Meta's cursor until there is no next page", async () => {
    requestSpy
      .mockResolvedValueOnce({ data: [{ date_start: "2026-08-01" }], paging: { cursors: { after: "c1" }, next: "url1" } })
      .mockResolvedValueOnce({ data: [{ date_start: "2026-08-02" }], paging: { cursors: { after: "c2" }, next: "url2" } })
      .mockResolvedValueOnce({ data: [{ date_start: "2026-08-03" }], paging: { cursors: { after: "c3" } } });

    const res = await getDailyInsights("tok", "act_1", { level: "campaign" });

    expect(requestSpy).toHaveBeenCalledTimes(3);
    expect(res.data.map((r) => r.dateStart)).toEqual(["2026-08-01", "2026-08-02", "2026-08-03"]);
    // page 2 and 3 carry the previous page's cursor
    expect(requestSpy.mock.calls[1][1].params.after).toBe("c1");
    expect(requestSpy.mock.calls[2][1].params.after).toBe("c2");
  });

  it("stops after one page when Meta offers no next link", async () => {
    // A cursor alone is not "more results" — Meta returns one on the last page too.
    requestSpy.mockResolvedValue({ data: [{ date_start: "2026-08-01" }], paging: { cursors: { after: "c1" } } });
    await getDailyInsights("tok", "act_1", { level: "campaign" });
    expect(requestSpy).toHaveBeenCalledTimes(1);
  });

  it("forwards an explicit page limit", async () => {
    requestSpy.mockResolvedValue(onePage([]));
    await getDailyInsights("tok", "act_1", { level: "campaign", limit: 1000 });
    expect(requestSpy.mock.calls[0][1].params.limit).toBe(1000);
  });
});
