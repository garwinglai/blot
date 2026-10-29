import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Meta adds an edited ad's new results to the same lifetime totals as the old words. Read
 * whole, those totals credit the new headline with the old headline's spend.
 */

const requests = [];
let answer = {};
vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({
    request: vi.fn(async (path, { params }) => {
      requests.push({ path, fields: params.fields });
      if (answer.fail) throw new Error("rate limited");
      return answer;
    }),
  }),
}));

const { loadEditSplits, beforeEdit } = await import("../editSplits");

const ad = (versions, extra = {}) => ({ meta_ad_id: "m1", versions, previous_creative: { headline: "Old words" }, ...extra });

beforeEach(() => { requests.length = 0; answer = {}; });

describe("loadEditSplits", () => {
  it("asks Meta for nothing when no ad was edited, which is nearly always", async () => {
    const out = await loadEditSplits({}, "u", [ad([{ shown_from: "2026-10-01T00:00:00Z" }])], { accessToken: "t" });
    expect(out.size).toBe(0);
    expect(requests).toHaveLength(0);
  });

  it("reads an edited ad's results from the day of its latest edit to today", async () => {
    answer = {
      campaign: { objective: "OUTCOME_LEADS" },
      insights: { data: [{ spend: "12.50", actions: [{ action_type: "lead", value: "2" }] }] },
    };
    const out = await loadEditSplits({}, "u", [ad([
      { shown_from: "2026-10-01T00:00:00Z" },
      { shown_from: "2026-10-29T17:34:37Z" },
    ])], { accessToken: "t", today: "2026-11-05" });
    expect(requests[0].fields).toContain('time_range({"since":"2026-10-29","until":"2026-11-05"})');
    expect(out.get("m1")).toEqual({
      edited_at: "2026-10-29T17:34:37Z",
      since: { spend_cents: 1250, conversions: 2 },
      previous: { headline: "Old words" },
    });
  });

  it("counts an edit with no delivery since as zero, not unknown", async () => {
    answer = { campaign: { objective: "OUTCOME_LEADS" }, insights: { data: [] } };
    const out = await loadEditSplits({}, "u", [ad([{ shown_from: "a" }, { shown_from: "2026-10-29T00:00:00Z" }])], { accessToken: "t" });
    expect(out.get("m1").since).toEqual({ spend_cents: 0, conversions: 0 });
  });

  it("leaves an ad out when Meta cannot be read, so it keeps its lifetime totals", async () => {
    answer = { fail: true };
    const out = await loadEditSplits({}, "u", [ad([{ shown_from: "a" }, { shown_from: "2026-10-29T00:00:00Z" }])], { accessToken: "t" });
    expect(out.size).toBe(0);
  });
});

describe("beforeEdit", () => {
  it("is lifetime minus what came after the edit, never below zero", () => {
    expect(beforeEdit({ spend_cents: 14247, conversions: 1 }, { since: { spend_cents: 1250, conversions: 0 } }))
      .toEqual({ spend_cents: 12997, conversions: 1 });
    expect(beforeEdit({ spend_cents: 100, conversions: 0 }, { since: { spend_cents: 300, conversions: 1 } }))
      .toEqual({ spend_cents: 0, conversions: 0 });
  });
});
