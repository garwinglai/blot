import { describe, it, expect, vi } from "vitest";
import { recordLaunchedAds, launchedAdRows, firstVersions } from "../recordLaunchedAds";

const generatedAds = [
  { id: "ad:0", metadata: { ad_index: 0 }, strategy: { angle_label: "Automation" } },
  { id: "ad:1", metadata: { ad_index: 1 }, strategy: null },
];
const campaignResults = [{
  campaignEntityId: "camp-1",
  createdAds: [
    // One creative routed into two ad sets is two Meta ads. The old record kept only the
    // first per creative, so the second ran untracked.
    { generatedAdId: "ad:0", metaAdId: 111, metaAdSetId: 900, metaCreativeId: 700, name: "Automation | Image" },
    { generatedAdId: "ad:0", metaAdId: 112, metaAdSetId: 901, metaCreativeId: 700, name: "Automation | Image" },
    { generatedAdId: "ad:1", metaAdId: 113, metaAdSetId: 900, metaCreativeId: 701, name: "Refund | Image" },
  ],
}];
const entityIdFor = (r) => r.campaignEntityId;

describe("launchedAdRows", () => {
  it("writes EVERY Meta ad, each pointing at the draft creative it came from", () => {
    const rows = launchedAdRows({ userId: "u", planId: "p", campaignResults, entityIdFor, generatedAds });
    expect(rows.map((r) => [r.meta_ad_id, r.meta_adset_id, r.ad_index])).toEqual([
      ["111", "900", 0], ["112", "901", 0], ["113", "900", 1],
    ]);
    expect(rows[0]).toMatchObject({
      user_id: "u", campaign_id: "camp-1", plan_id: "p", meta_creative_id: "700",
      source: "plan_launch", name: "Automation | Image", strategy: { angle_label: "Automation" },
    });
  });

  it("skips a result whose campaign has no internal row rather than writing an unlinked ad", () => {
    expect(launchedAdRows({ userId: "u", planId: "p", campaignResults, entityIdFor: () => null, generatedAds })).toEqual([]);
  });
});

describe("recordLaunchedAds", () => {
  it("inserts the rows and reports the count", async () => {
    const insert = vi.fn(async () => ({ error: null }));
    const res = await recordLaunchedAds({ supabase: { from: () => ({ insert }) }, userId: "u", planId: "p", campaignResults, entityIdFor, generatedAds });
    expect(insert).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ meta_ad_id: "112" })]));
    expect(res).toEqual({ recorded: 3, skipped: 0 });
  });

  // The ads already exist on Meta by now; a throw here would leave the plan launchable
  // again over them. A failed write is reported, never thrown.
  it("never throws when the write fails", async () => {
    const insert = vi.fn(async () => ({ error: { message: "permission denied" } }));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await recordLaunchedAds({ supabase: { from: () => ({ insert }) }, userId: "u", planId: "p", campaignResults, entityIdFor, generatedAds });
    expect(res).toEqual({ recorded: 0, skipped: 3, error: "permission denied" });
    spy.mockRestore();
  });
});

describe("firstVersions", () => {
  // The version is what links a Meta ad to its words; the picture Meta was given is what
  // later tells a picture swap in Ads Manager from a words-only edit.
  it("links each launched Meta ad to the draft version it showed, with its picture", () => {
    const rows = launchedAdRows({ userId: "u", planId: "p", campaignResults, entityIdFor, generatedAds });
    const versions = firstVersions(rows, { 0: "cre-0", 1: "cre-1" }, { 0: "hash-0" });
    expect(versions.map((v) => [v.meta_ad_id, v.creative_id, v.meta_media_key, v.changed_by])).toEqual([
      ["111", "cre-0", "hash-0", "blot"], ["112", "cre-0", "hash-0", "blot"], ["113", "cre-1", null, "blot"],
    ]);
    expect(versions[0].shown_from).toBe(rows[0].launched_at);
  });
});
