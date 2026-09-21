import { describe, it, expect } from "vitest";
import { adsNeedingAiLabel, assetIdsForGeneratedAd } from "../aiLabelAds";

const made = { id: "a1", generation_prompt: "a bowl of soup, studio light" };
const theirs = { id: "a2", generation_prompt: null };

const genAd = (id, assetId) => ({ id, metadata: { asset_id: assetId } });
const created = (name, adId, metaAdId = `meta_${adId}`) =>
  ({ name, metaAdId, generatedAdId: adId, mediaAdIds: [adId] });
const names = (out) => out.ads.map((a) => a.name);

describe("adsNeedingAiLabel", () => {
  it("names only the ads whose picture Blot made", () => {
    const out = adsNeedingAiLabel({
      createdAds: [created("Pain | Image | 09-21-2026", "g1"), created("Proof | Image | 09-21-2026", "g2")],
      generatedAdsById: { g1: genAd("g1", "a1"), g2: genAd("g2", "a2") },
      assetsById: { a1: made, a2: theirs },
    });
    expect(names(out)).toEqual(["Pain | Image | 09-21-2026"]);
    expect(out.total).toBe(2);
  });

  it("counts one ad once when it fans into several ad sets", () => {
    const name = "Pain | Image | 09-21-2026";
    const out = adsNeedingAiLabel({
      createdAds: [
        created(name, "g1", "meta_1"), created(name, "g1", "meta_2"), created(name, "g1", "meta_3"),
      ],
      generatedAdsById: { g1: genAd("g1", "a1") },
      assetsById: { a1: made },
    });
    expect(out.ads).toHaveLength(1);
    expect(out.total).toBe(1);
    // Every Meta ad carrying that name needs its own tick, so all three link out.
    expect(out.ads[0].ids).toEqual(["meta_1", "meta_2", "meta_3"]);
  });

  it("discloses a carousel when any one card was made by Blot", () => {
    const carousel = { id: "g1", metadata: { cards: [{ asset_id: "a2" }, { asset_id: "a1" }] } };
    const out = adsNeedingAiLabel({
      createdAds: [created("Bundle | Carousel | 09-21-2026", "g1")],
      generatedAdsById: { g1: carousel },
      assetsById: { a1: made, a2: theirs },
    });
    expect(names(out)).toEqual(["Bundle | Carousel | 09-21-2026"]);
  });

  it("discloses when an asset can't be looked up, because a missing declaration is the costly one", () => {
    const out = adsNeedingAiLabel({
      createdAds: [created("Pain | Image | 09-21-2026", "g1")],
      generatedAdsById: { g1: genAd("g1", "gone") },
      assetsById: {},
    });
    expect(names(out)).toEqual(["Pain | Image | 09-21-2026"]);
  });

  it("covers every DCO component, not just the one mapped for tracking", () => {
    const out = adsNeedingAiLabel({
      createdAds: [{ name: "Leads — DCO Ad", metaAdId: "meta_dco", generatedAdId: "g2", mediaAdIds: ["g2", "g1"] }],
      generatedAdsById: { g1: genAd("g1", "a1"), g2: genAd("g2", "a2") },
      assetsById: { a1: made, a2: theirs },
    });
    expect(names(out)).toEqual(["Leads — DCO Ad"]);
  });

  it("says nothing when every picture is the owner's own", () => {
    const out = adsNeedingAiLabel({
      createdAds: [created("Proof | Image | 09-21-2026", "g2")],
      generatedAdsById: { g2: genAd("g2", "a2") },
      assetsById: { a2: theirs },
    });
    expect(out).toEqual({ ads: [], total: 1 });
  });

  it("skips an ad the push could not name", () => {
    expect(adsNeedingAiLabel({ createdAds: [{ metaAdId: "1" }] })).toEqual({ ads: [], total: 0 });
  });
});

describe("assetIdsForGeneratedAd", () => {
  it("prefers the carousel's cards over the row's own asset", () => {
    expect(assetIdsForGeneratedAd({ metadata: { asset_id: "a1", cards: [{ asset_id: "c1" }] } }))
      .toEqual(["c1"]);
  });

  it("returns nothing for a row with no media", () => {
    expect(assetIdsForGeneratedAd(undefined)).toEqual([]);
  });
});
