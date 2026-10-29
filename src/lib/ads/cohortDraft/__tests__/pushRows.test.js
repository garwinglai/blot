/**
 * Tests for the drafts → push rows transform. All pure: nothing here is saved.
 */

import { describe, it, expect } from "vitest";
import { groupCreativesForPush, buildPushRows, pushAssetIds } from "../pushRows";

function completeCreative({ ad_index, angleLabel, headline, primary, cta, asset = "asset-1", role = "cold", placements = null, ad_set_index }) {
  return {
    ad_index,
    ad_set_role: role,
    ...(ad_set_index != null ? { ad_set_index } : {}),
    angle: { label: angleLabel },
    asset_id: asset,
    cta,
    copy: {
      primary_texts: [{ text: primary }],
      headlines: [{ text: headline }],
      descriptions: [],
    },
    placements,
  };
}

describe("groupCreativesForPush (pure transform)", () => {
  // Push sends each ad to its own Destination, so the bridge carries it as written: an emptied
  // one stays empty rather than becoming the product page.
  it("carries each ad's Destination to push, including one the owner emptied", () => {
    const creatives = [
      { ...completeCreative({ ad_index: 0, angleLabel: "A", headline: "H", primary: "P", cta: "SHOP_NOW" }), landing_url: "https://shop.com/a" },
      { ...completeCreative({ ad_index: 1, angleLabel: "A", headline: "H2", primary: "P2", cta: "SHOP_NOW" }), landing_url: "" },
      completeCreative({ ad_index: 2, angleLabel: "A", headline: "H3", primary: "P3", cta: "SHOP_NOW" }),
    ];
    const links = groupCreativesForPush(creatives).adsPerExperimentIndex.flat().map((a) => a.landing_url);
    expect(links).toEqual(["https://shop.com/a", "", null]);
  });

  it("returns empty when no creatives are complete", () => {
    const incomplete = [{ ad_index: 0, angle: null }];
    const out = groupCreativesForPush(incomplete);
    expect(out.experiments).toEqual([]);
    expect(out.adsPerExperimentIndex).toEqual([]);
  });

  it("groups ads by angle into one experiment per angle", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "Head 1", primary: "P1", cta: "SHOP_NOW" }),
      completeCreative({ ad_index: 1, angleLabel: "Benefit", headline: "Head 2", primary: "P2", cta: "SHOP_NOW" }),
      completeCreative({ ad_index: 2, angleLabel: "Social Proof", headline: "Head 3", primary: "P3", cta: "LEARN_MORE" }),
    ];
    const out = groupCreativesForPush(creatives);
    expect(out.experiments).toHaveLength(2);
    expect(out.adsPerExperimentIndex).toHaveLength(2);

    const benefitExp = out.experiments.find((e) => e.angle_id === "benefit");
    expect(benefitExp.hooks).toBeUndefined(); // no hooks field on this shape
    expect(benefitExp.headlines.map((h) => h.text)).toEqual(["Head 1", "Head 2"]);
    expect(benefitExp.primary_text.map((p) => p.text)).toEqual(["P1", "P2"]);
    expect(benefitExp.ctas.map((c) => c.text)).toEqual(["SHOP_NOW"]); // deduped

    const socialExp = out.experiments.find((e) => e.angle_id === "social_proof");
    expect(socialExp.hooks).toBeUndefined();
    expect(socialExp.primary_text.map((p) => p.text)).toEqual(["P3"]);
  });

  it("dedupes headlines/primary_text/ctas across ads in an angle", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "Same", primary: "Same body", cta: "SHOP_NOW" }),
      completeCreative({ ad_index: 1, angleLabel: "Benefit", headline: "Same", primary: "Same body", cta: "SHOP_NOW" }),
    ];
    const out = groupCreativesForPush(creatives);
    expect(out.experiments[0].hooks).toBeUndefined();
    expect(out.experiments[0].headlines).toHaveLength(1);
    expect(out.experiments[0].primary_text).toHaveLength(1);
    expect(out.experiments[0].ctas).toHaveLength(1);
  });

  it("derives angle_id from label using snake_case slug", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Problem / Solution", headline: "H", primary: "P", cta: "X" }),
    ];
    const out = groupCreativesForPush(creatives);
    expect(out.experiments[0].angle_id).toBe("problem_solution");
  });

  it("keys ad_set_id_local by ad set, not ad_index — no planData collapses to set 0", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H", primary: "P", cta: "X", asset: "asset-A", role: "cold", placements: ["feed"] }),
      completeCreative({ ad_index: 1, angleLabel: "Benefit", headline: "H2", primary: "P2", cta: "X", asset: "asset-B", role: "retargeting", placements: null }),
    ];
    const out = groupCreativesForPush(creatives);
    const ads = out.adsPerExperimentIndex[0];
    // With no plan context, every ad lands in the single consolidated set (0).
    expect(ads[0]).toMatchObject({ asset_id: "asset-A", ad_set_id_local: "local_ad_set_0", placements: ["feed"], angle_id: "benefit" });
    expect(ads[1]).toMatchObject({ asset_id: "asset-B", ad_set_id_local: "local_ad_set_0", placements: null });
  });

  it("routes each ad to its ad set on a multi-set plan (explicit index + role fallback)", () => {
    const planData = { ad_sets: [{ role: "prospecting" }, { role: "retention" }] };
    const creatives = [
      // Explicit ad_set_index (e.g. a manually-added ad) → that set.
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H", primary: "P", cta: "X", asset: "a0", ad_set_index: 1 }),
      // No ad_set_index, retargeting role → the retention set via getCreativeAdSetIndex fallback.
      completeCreative({ ad_index: 1, angleLabel: "Benefit", headline: "H2", primary: "P2", cta: "X", asset: "a1", role: "retargeting" }),
      // Cold role → the prospecting set (index 0).
      completeCreative({ ad_index: 2, angleLabel: "Benefit", headline: "H3", primary: "P3", cta: "X", asset: "a2", role: "cold" }),
    ];
    const byAsset = {};
    for (const ad of groupCreativesForPush(creatives, planData).adsPerExperimentIndex.flat()) {
      byAsset[ad.asset_id] = ad.ad_set_id_local;
    }
    expect(byAsset.a0).toBe("local_ad_set_1");
    expect(byAsset.a1).toBe("local_ad_set_1");
    expect(byAsset.a2).toBe("local_ad_set_0");
  });

  it("excludes incomplete ads from the bridge output", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H", primary: "P", cta: "X" }),
      { ad_index: 1, angle: { label: "Promo" }, asset_id: null, cta: null, copy: { primary_texts: [], headlines: [] } },
    ];
    const out = groupCreativesForPush(creatives);
    expect(out.experiments).toHaveLength(1);
    expect(out.experiments[0].angle_id).toBe("benefit");
  });
});

describe("buildPushRows (in memory)", () => {
  const media = (urls) => Object.fromEntries(Object.entries(urls).map(([id, url]) => [id, { url, isVideo: false }]));

  it("builds one experiment per angle and one ad per creative, with the signed image", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H1", primary: "P1", cta: "SHOP_NOW", asset: "asset-A" }),
      completeCreative({ ad_index: 1, angleLabel: "Promo", headline: "H2", primary: "P2", cta: "LEARN_MORE", asset: "asset-B" }),
    ];
    const { experiments, generatedAds } = buildPushRows({
      creatives,
      mediaById: media({ "asset-A": "https://cdn/a.jpg", "asset-B": "https://cdn/b.jpg" }),
    });
    expect(experiments.map((e) => e.id)).toEqual(["angle:benefit", "angle:promo"]);
    expect(generatedAds.map((a) => [a.id, a.experiment_id, a.image_url])).toEqual([
      ["ad:0", "angle:benefit", "https://cdn/a.jpg"],
      ["ad:1", "angle:promo", "https://cdn/b.jpg"],
    ]);
  });

  // The push names every ad by metadata.ad_index, and meta_ads records it so a launched
  // ad traces back to its draft. It must not depend on the strategy stamp carrying it.
  it("carries each ad's draft index and its strategy on their own", () => {
    const { generatedAds } = buildPushRows({
      creatives: [completeCreative({ ad_index: 3, angleLabel: "Benefit", headline: "H", primary: "P", cta: "SHOP_NOW", asset: "asset-A" })],
      mediaById: media({ "asset-A": "https://cdn/a.jpg" }),
    });
    expect(generatedAds[0].metadata.ad_index).toBe(3);
    expect(generatedAds[0].strategy).toEqual(expect.objectContaining({ angle_label: "Benefit" }));
  });

  it("returns nothing when no creatives are complete", () => {
    expect(buildPushRows({ creatives: [{ ad_index: 0, angle: null }] }))
      .toEqual({ experiments: [], generatedAds: [] });
  });

  it("leaves image_url null when the asset did not resolve, so push's ready filter skips it", () => {
    const { generatedAds } = buildPushRows({
      creatives: [completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H", primary: "P", cta: "SHOP_NOW", asset: "asset-A" })],
      mediaById: {},
    });
    expect(generatedAds[0].image_url).toBeNull();
  });
});

describe("pushAssetIds", () => {
  it("collects the primary, every ratio variant and every carousel card, once each", () => {
    const creatives = [
      {
        ...completeCreative({ ad_index: 0, angleLabel: "A", headline: "H", primary: "P", cta: "SHOP_NOW", asset: "a1" }),
        asset_variants: { "4:5": { asset_id: "a1-45" }, "9:16": { asset_id: "a1-916" } },
      },
      {
        ...completeCreative({ ad_index: 1, angleLabel: "A", headline: "H", primary: "P", cta: "SHOP_NOW", asset: "a1" }),
      },
    ];
    expect(pushAssetIds(creatives).sort()).toEqual(["a1", "a1-45", "a1-916"]);
  });
});

describe("groupCreativesForPush — carousel", () => {
  const uid = (n) => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}`;

  const carousel = {
    ad_index: 0,
    ad_set_role: "cold",
    media_type: "carousel",
    angle: { label: "Range" },
    cta: "SHOP_NOW",
    cards: [
      { asset_id: uid("a"), headline: "One" },
      { asset_id: uid("b"), headline: "Two" },
    ],
    copy: { primary_texts: [{ text: "Shop the range" }], headlines: [], descriptions: [] },
  };

  it("carries media_type + cards on the ad row and counts as complete", () => {
    const out = groupCreativesForPush([carousel]);
    expect(out.experiments).toHaveLength(1);
    const ad = out.adsPerExperimentIndex[0][0];
    expect(ad.media_type).toBe("carousel");
    expect(ad.cards).toHaveLength(2);
    expect(ad.cards[0].headline).toBe("One");
  });

  it("an image creative gets media_type image and null cards", () => {
    const image = completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H", primary: "P", cta: "SHOP_NOW" });
    const ad = groupCreativesForPush([image]).adsPerExperimentIndex[0][0];
    expect(ad.media_type).toBe("image");
    expect(ad.cards).toBe(null);
  });
});

describe("groupCreativesForPush — text placement", () => {
  const base = { ad_index: 0, angleLabel: "Problem-aware", headline: "H", primary: "P", cta: "SHOP_NOW" };

  it("carries the owner's per-ad answer through to the push", () => {
    const ruled = { setting: true, decided_by: "user", reason: null };
    const { adsPerExperimentIndex } = groupCreativesForPush([
      { ...completeCreative(base), text_placement: ruled },
    ]);
    expect(adsPerExperimentIndex[0][0].text_placement).toEqual(ruled);
  });

  // ⚠️ An ad nobody ruled on carries null, NOT false — push reads that as "fall
  // back to the plan, then to the copy". Sending false would silently pin every
  // untouched ad to off and strand the whole decision.
  it("leaves an unruled ad unruled", () => {
    const { adsPerExperimentIndex } = groupCreativesForPush([completeCreative(base)]);
    expect(adsPerExperimentIndex[0][0].text_placement).toBeNull();
  });
});
