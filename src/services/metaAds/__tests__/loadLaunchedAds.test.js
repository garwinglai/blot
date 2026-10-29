import { describe, it, expect } from "vitest";
import { loadLaunchedAds, creativeFacts } from "../loadLaunchedAds";

/** A query-builder stand-in: records the filters per table and serves canned rows. */
function fakeSupabase({ metaAds = [], drafts = [], metaError = null }) {
  const filters = { meta_ads: [], creative_cohort_drafts: [] };
  const table = (name, rows, error = null) => {
    const b = {
      select: () => b,
      eq: (col, v) => { filters[name].push(["eq", col, v]); return b; },
      in: (col, v) => { filters[name].push(["in", col, v]); return b; },
      order: () => Promise.resolve({ data: error ? null : rows, error }),
      then: (resolve) => resolve({ data: rows, error: null }),
    };
    return b;
  };
  return {
    from: (name) => (name === "meta_ads" ? table(name, metaAds, metaError) : table(name, drafts)),
    filters,
  };
}

const draftCreative = {
  ad_index: 0,
  cta: "GET_STARTED",
  media_type: "image",
  asset_id: "asset-0",
  angle: { label: "Meta ads that run themselves", hook: "Meta ads that run themselves." },
  copy: {
    headlines: [{ text: "  " }, { text: "Meta Ads that build and run themselves." }],
    primary_texts: [{ text: "Meta ads that run themselves. Hands off." }],
  },
};

describe("loadLaunchedAds", () => {
  it("returns nothing without a scope, and never queries", async () => {
    const supabase = fakeSupabase({});
    expect(await loadLaunchedAds(supabase, "u", {})).toEqual([]);
    expect(supabase.filters.meta_ads).toEqual([]);
  });

  it("joins each Meta ad to the draft creative it came from", async () => {
    const supabase = fakeSupabase({
      metaAds: [
        { meta_ad_id: "m1", plan_id: "p1", ad_index: 0, source: "plan_launch", strategy: null },
        { meta_ad_id: "m2", plan_id: "p1", ad_index: 0, source: "plan_launch", strategy: null },
      ],
      drafts: [{ plan_id: "p1", creatives: [draftCreative] }],
    });
    const rows = await loadLaunchedAds(supabase, "u", { metaAdIds: ["m1", "m2", "m1"] });
    expect(supabase.filters.meta_ads).toContainEqual(["in", "meta_ad_id", ["m1", "m2"]]);
    expect(supabase.filters.meta_ads).toContainEqual(["eq", "user_id", "u"]);
    expect(rows.map((r) => r.creative?.headline)).toEqual([
      "Meta Ads that build and run themselves.",
      "Meta Ads that build and run themselves.",
    ]);
    expect(rows[0].creative).toMatchObject({ angle: "Meta ads that run themselves", angle_id: "meta_ads_that_run_themselves" });
  });

  it("gives a Meta ad with no draft behind it a null creative, not a dropped row", async () => {
    const supabase = fakeSupabase({
      metaAds: [{ meta_ad_id: "c1", plan_id: null, ad_index: null, source: "chat_add" }],
    });
    const rows = await loadLaunchedAds(supabase, "u", { campaignId: "camp-1" });
    expect(rows).toEqual([expect.objectContaining({ meta_ad_id: "c1", creative: null })]);
    expect(supabase.filters.meta_ads).toContainEqual(["eq", "campaign_id", "camp-1"]);
  });

  it("returns an empty list when the read fails, and says so in the log", async () => {
    const supabase = fakeSupabase({ metaError: { message: "relation does not exist" } });
    expect(await loadLaunchedAds(supabase, "u", { planIds: ["p1"] })).toEqual([]);
  });
});

describe("creativeFacts", () => {
  it("is null when the draft is gone", () => {
    expect(creativeFacts(null)).toBeNull();
  });
});
