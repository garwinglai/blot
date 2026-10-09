import { describe, it, expect, vi } from "vitest";
import { fetchCampaignHealthData } from "../fetchCampaignHealthData";

function mockSupabase(overrides = {}) {
  const defaultData = { data: [], error: null };
  const makeQuery = (data) => ({
    select: () => ({
      eq: function () { return this; },
      in: function () { return this; },
      or: function () { return this; },
      order: function () { return this; },
      limit: function () { return data || defaultData; },
      ...data,
    }),
  });

  return {
    from: vi.fn((table) => {
      const tableData = overrides[table];
      return makeQuery(tableData);
    }),
  };
}

describe("fetchCampaignHealthData", () => {
  it("returns empty object for empty campaignIds", async () => {
    const result = await fetchCampaignHealthData({}, "user1", []);
    expect(result).toEqual({});
  });

  it("returns empty object for null campaignIds", async () => {
    const result = await fetchCampaignHealthData({}, "user1", null);
    expect(result).toEqual({});
  });

  it("returns structured data per campaign ID", async () => {
    const healthRow = { campaign_id: "c1", composite_health: "healthy" };
    const diagnosisRow = { campaign_id: "c1", rule_key: "fatigue", severity: "warning" };

    // Create a mock that tracks .from() calls and returns appropriate data
    const supabase = {
      from: vi.fn().mockImplementation((table) => {
        const chain = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          or: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: () => chain,
        };

        if (table === "campaign_health_scores") {
          Object.assign(chain, { data: [healthRow], error: null });
        } else if (table === "diagnosis_results") {
          Object.assign(chain, { data: [diagnosisRow], error: null });
        } else {
          Object.assign(chain, { data: [], error: null });
        }

        // Make chain methods return a thenable with data
        const makeChain = () => {
          const c = {
            data: chain.data,
            error: chain.error,
            select: () => makeChain(),
            eq: () => makeChain(),
            in: () => makeChain(),
            or: () => makeChain(),
            order: () => makeChain(),
            limit: () => ({ data: chain.data, error: chain.error }),
          };
          return c;
        };
        return makeChain();
      }),
    };

    const result = await fetchCampaignHealthData(supabase, "user1", ["c1"]);
    expect(result).toHaveProperty("c1");
    expect(result.c1).toHaveProperty("health");
    expect(result.c1).toHaveProperty("diagnoses");
    expect(result.c1).toHaveProperty("actions");
    expect(result.c1).toHaveProperty("evaluations");
  });

  it("returns null health for campaigns with no health scores", async () => {
    const supabase = {
      from: vi.fn().mockImplementation(() => {
        const chain = {
          select: () => chain, eq: () => chain, in: () => chain, or: () => chain,
          order: () => chain, limit: () => ({ data: [], error: null }),
        };
        return chain;
      }),
    };

    const result = await fetchCampaignHealthData(supabase, "user1", ["c1"]);
    expect(result.c1.health).toBeNull();
    expect(result.c1.diagnoses).toEqual([]);
  });

  it("returns only the morning checks newer than the latest full read", async () => {
    const supabase = mockSupabase({
      campaign_health_scores: { data: [{ campaign_id: "c1", composite_health: "watch", computed_at: "2026-10-05T14:00:00.5+00:00" }], error: null },
      campaign_morning_checks: { data: [
        { id: "k3", campaign_id: "c1", checked_at: "2026-10-07T14:00:00.123456+00:00", note: "today" },
        { id: "k2", campaign_id: "c1", checked_at: "2026-10-06T14:00:00+00:00", note: "yesterday" },
        { id: "k1", campaign_id: "c1", checked_at: "2026-10-04T14:00:00+00:00", note: "before the read" },
      ], error: null },
    });
    const result = await fetchCampaignHealthData(supabase, "user1", ["c1"]);
    expect(result.c1.morningChecks.map((c) => c.id)).toEqual(["k3", "k2"]);
  });
});

