import { describe, it, expect } from "vitest";
import { loadLaunchedAds, creativeFacts } from "../loadLaunchedAds";
import { fakeDraftDb } from "@/lib/ads/cohortDraft/__tests__/fakeDraftDb";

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
const launched = (meta_ad_id, over = {}) => ({
  user_id: "u", meta_ad_id, campaign_id: "camp-1", plan_id: "p1", ad_index: 0, source: "plan_launch",
  launched_at: "2026-10-01T00:00:00Z", strategy: null, ...over,
});

function db({ metaAds = [], versions = [], creatives = [draftCreative] } = {}) {
  const supabase = fakeDraftDb({ drafts: [{ plan_id: "p1", user_id: "u", creatives }], metaAds });
  const slot = supabase.rows("ad_creatives")[0];
  for (const v of versions) supabase.rows("meta_ad_versions").push({ user_id: "u", creative_id: slot?.id, ...v });
  return { supabase, slot };
}

describe("loadLaunchedAds", () => {
  it("returns nothing without a scope, and never queries", async () => {
    const { supabase } = db();
    expect(await loadLaunchedAds(supabase, "u", {})).toEqual([]);
  });

  it("reads each Meta ad's words from the version it launched with", async () => {
    const { supabase } = db({
      metaAds: [launched("m1"), launched("m2")],
      versions: [
        { meta_ad_id: "m1", shown_from: "2026-10-01T00:00:00Z", changed_by: "blot" },
        { meta_ad_id: "m2", shown_from: "2026-10-01T00:00:00Z", changed_by: "blot" },
      ],
    });
    const rows = await loadLaunchedAds(supabase, "u", { metaAdIds: ["m1", "m2", "m1"] });
    expect(rows.map((r) => r.creative?.headline)).toEqual([
      "Meta Ads that build and run themselves.",
      "Meta Ads that build and run themselves.",
    ]);
    expect(rows[0].creative).toMatchObject({ angle: "Meta ads that run themselves", angle_id: "meta_ads_that_run_themselves" });
    expect(rows[0].versions).toHaveLength(1);
  });

  // An edit in Ads Manager makes a new version; from then on the ad's words are the new ones.
  it("follows the latest version, so an ad edited in Ads Manager shows its new words", async () => {
    const { supabase, slot } = db({ metaAds: [launched("m1")] });
    supabase.rows("ad_creatives").push({
      id: "edited", user_id: "u", plan_id: "p1", ad_index: 0, origin: "ads_manager", superseded_at: null,
      body: { ...draftCreative, copy: { headlines: [{ text: "Your ads, on autopilot." }] } },
    });
    supabase.rows("meta_ad_versions").push(
      { user_id: "u", meta_ad_id: "m1", creative_id: slot.id, shown_from: "2026-10-01T00:00:00Z", changed_by: "blot" },
      { user_id: "u", meta_ad_id: "m1", creative_id: "edited", shown_from: "2026-10-15T00:00:00Z", changed_by: "ads_manager" },
    );
    const [row] = await loadLaunchedAds(supabase, "u", { metaAdIds: ["m1"] });
    expect(row.creative.headline).toBe("Your ads, on autopilot.");
    expect(row.creative_id).toBe("edited");
    expect(row.versions.map((v) => v.changed_by)).toEqual(["blot", "ads_manager"]);
  });

  it("falls back to the draft slot for an ad recorded before versions existed", async () => {
    const { supabase } = db({ metaAds: [launched("m1")] });
    const [row] = await loadLaunchedAds(supabase, "u", { campaignId: "camp-1" });
    expect(row.creative.headline).toBe("Meta Ads that build and run themselves.");
    expect(row.versions).toEqual([]);
  });

  it("gives a Meta ad with no draft behind it a null creative, not a dropped row", async () => {
    const { supabase } = db({ metaAds: [launched("c1", { plan_id: null, ad_index: null, source: "chat_add" })] });
    const rows = await loadLaunchedAds(supabase, "u", { campaignId: "camp-1" });
    expect(rows).toEqual([expect.objectContaining({ meta_ad_id: "c1", creative: null })]);
  });
});

describe("creativeFacts", () => {
  it("is null when the draft is gone", () => {
    expect(creativeFacts(null)).toBeNull();
  });
});
