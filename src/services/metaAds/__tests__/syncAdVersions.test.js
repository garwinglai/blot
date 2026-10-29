import { describe, it, expect, vi } from "vitest";
import { syncAdVersions, liveContent, versionBody } from "../syncAdVersions";
import { fakeDraftDb } from "@/lib/ads/cohortDraft/__tests__/fakeDraftDb";

/**
 * Meta lets anyone edit a live ad in Ads Manager. It stays the same ad, pointed at a new
 * creative. Before this, Blot kept crediting the ad's results to the words it launched with.
 */

const launchedBody = {
  ad_index: 0,
  angle: { label: "Automation", hook: "Meta ads that run themselves." },
  asset_id: "asset-0",
  cta: "GET_STARTED",
  copy: { headlines: [{ text: "Meta Ads that build and run themselves." }], primary_texts: [{ text: "Hands off." }] },
};

function launchedDb() {
  const db = fakeDraftDb({ drafts: [{ plan_id: "p1", user_id: "u", creatives: [launchedBody] }] });
  const slot = db.rows("ad_creatives")[0];
  db.rows("meta_ad_versions").push({
    user_id: "u", meta_ad_id: "m1", creative_id: slot.id, meta_creative_id: "cr-1",
    meta_media_key: "hash-1", shown_from: "2026-10-01T00:00:00Z", changed_by: "blot",
  });
  return { db, slot };
}

// What getAdsByCampaign hands back for one ad (transformAd → extractCreativeDetails).
const liveAd = ({ creativeId = "cr-2", title = "Your ads, on autopilot.", body = "Hands off.", hash = "hash-1", updatedTime = "2026-10-15T10:00:00Z" } = {}) => ({
  id: "m1",
  creativeId,
  updatedTime,
  creative: {
    id: creativeId, headline: title, title, body, imageHash: hash, callToAction: "GET_STARTED",
    callToActionDisplay: "Get Started", linkUrl: "https://blot.dev", objectStorySpec: null, assetFeedSpec: null,
  },
});

describe("syncAdVersions", () => {
  it("records a words-only edit made in Ads Manager as a new version, keeping the bet and the picture", async () => {
    const { db, slot } = launchedDb();
    const { recorded } = await syncAdVersions(db, "u", [liveAd()]);
    expect(recorded).toEqual(["m1"]);

    const versions = db.rows("meta_ad_versions");
    expect(versions).toHaveLength(2);
    expect(versions[1]).toMatchObject({ meta_ad_id: "m1", meta_creative_id: "cr-2", changed_by: "ads_manager", shown_from: "2026-10-15T10:00:00Z" });

    const now = db.ads("p1")[0];
    expect(now.copy.headlines).toEqual([{ text: "Your ads, on autopilot." }]);
    expect(now.angle.label).toBe("Automation");
    expect(now.asset_id).toBe("asset-0");
    // The version that ran is kept, untouched, and marked replaced.
    const old = db.rows("ad_creatives").find((r) => r.id === slot.id);
    expect(old.superseded_at).not.toBeNull();
    expect(old.body.copy.headlines).toEqual([{ text: "Meta Ads that build and run themselves." }]);
  });

  it("drops the draft's picture when Ads Manager swapped it, since Blot did not make the new one", async () => {
    const { db } = launchedDb();
    await syncAdVersions(db, "u", [liveAd({ hash: "hash-2" })]);
    expect(db.ads("p1")[0].asset_id).toBeNull();
  });

  it("does nothing when Meta still shows the recorded creative", async () => {
    const { db } = launchedDb();
    const { recorded } = await syncAdVersions(db, "u", [liveAd({ creativeId: "cr-1" })]);
    expect(recorded).toEqual([]);
    expect(db.writes).toHaveLength(0);
  });

  it("ignores Meta ads Blot never made", async () => {
    const { db } = launchedDb();
    const { recorded } = await syncAdVersions(db, "u", [{ ...liveAd(), id: "imported-ad" }]);
    expect(recorded).toEqual([]);
  });

  it("dates Blot's own live edit now, not from Meta's updated_time", async () => {
    const { db } = launchedDb();
    await syncAdVersions(db, "u", [liveAd()], { changedBy: "blot", now: "2026-10-20T00:00:00Z" });
    expect(db.rows("meta_ad_versions")[1]).toMatchObject({ changed_by: "blot", shown_from: "2026-10-20T00:00:00Z" });
    expect(db.ads("p1")[0]).toBeTruthy();
  });

  // One creative launched into two ad sets is two Meta ads. Edited on both, the slot must
  // still end with exactly one current version.
  it("keeps one current version per ad when two Meta ads of one creative are both edited", async () => {
    const { db, slot } = launchedDb();
    db.rows("meta_ad_versions").push({
      user_id: "u", meta_ad_id: "m2", creative_id: slot.id, meta_creative_id: "cr-1",
      meta_media_key: "hash-1", shown_from: "2026-10-01T00:00:00Z", changed_by: "blot",
    });
    await syncAdVersions(db, "u", [liveAd(), { ...liveAd({ creativeId: "cr-3" }), id: "m2" }]);
    const current = db.rows("ad_creatives").filter((r) => r.plan_id === "p1" && r.superseded_at == null);
    expect(current).toHaveLength(1);
    expect(db.rows("meta_ad_versions").filter((v) => v.changed_by === "ads_manager")).toHaveLength(2);
  });

  it("never throws: a read that cannot record a version must still answer", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { from: () => { throw new Error("db down"); } };
    await expect(syncAdVersions(broken, "u", [liveAd()])).resolves.toEqual({ recorded: [] });
    spy.mockRestore();
  });
});

describe("liveContent", () => {
  // Blot ships several wordings per ad and Meta rotates them; the first alone is not the ad.
  it("keeps every wording an Advantage+ creative rotates through", () => {
    const content = liveContent({
      id: "cr", objectStorySpec: null, callToActionDisplay: null,
      assetFeedSpec: { titles: [{ text: "A" }, { text: "B" }], bodies: [{ text: "x" }, { text: "y" }], images: [{ hash: "h" }] },
    });
    expect(content.headlines).toEqual(["A", "B"]);
    expect(content.primary_texts).toEqual(["x", "y"]);
    expect(content.media_key).toBe("h");
  });

  it("reads a raw Meta creative too (the live-edit path)", () => {
    const content = liveContent({ id: "cr", object_story_spec: { link_data: { name: "Headline", message: "Body", image_hash: "h9" } } });
    expect(content.headlines).toEqual(["Headline"]);
    expect(content.primary_texts).toEqual(["Body"]);
  });
});

describe("versionBody", () => {
  it("leaves a field alone when Meta returned nothing for it", () => {
    const body = versionBody(launchedBody, { headlines: [], primary_texts: [], descriptions: [], cta: null, link: null, media_key: null });
    expect(body.copy).toEqual(launchedBody.copy);
  });
});
