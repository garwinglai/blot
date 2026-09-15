/**
 * Tests for the cohort → experiments + generated_ads bridge.
 *
 * Pure function bridgeCohortToRows() is the priority — that's the actual
 * transform Meta push depends on. persistBridge() is the I/O wrapper; we
 * spot-check a couple of paths with mocked supabase.
 */

import { describe, it, expect, vi } from "vitest";
import { bridgeCohortToRows, persistBridge } from "../bridgeToExperiments";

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

describe("bridgeCohortToRows (pure transform)", () => {
  // Push sends each ad to its own Destination, so the bridge carries it as written: an emptied
  // one stays empty rather than becoming the product page.
  it("carries each ad's Destination to push, including one the owner emptied", () => {
    const creatives = [
      { ...completeCreative({ ad_index: 0, angleLabel: "A", headline: "H", primary: "P", cta: "SHOP_NOW" }), landing_url: "https://shop.com/a" },
      { ...completeCreative({ ad_index: 1, angleLabel: "A", headline: "H2", primary: "P2", cta: "SHOP_NOW" }), landing_url: "" },
      completeCreative({ ad_index: 2, angleLabel: "A", headline: "H3", primary: "P3", cta: "SHOP_NOW" }),
    ];
    const links = bridgeCohortToRows(creatives).adsPerExperimentIndex.flat().map((a) => a.landing_url);
    expect(links).toEqual(["https://shop.com/a", "", null]);
  });

  it("returns empty when no creatives are complete", () => {
    const incomplete = [{ ad_index: 0, angle: null }];
    const out = bridgeCohortToRows(incomplete);
    expect(out.experiments).toEqual([]);
    expect(out.adsPerExperimentIndex).toEqual([]);
  });

  it("groups ads by angle into one experiment per angle", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "Head 1", primary: "P1", cta: "SHOP_NOW" }),
      completeCreative({ ad_index: 1, angleLabel: "Benefit", headline: "Head 2", primary: "P2", cta: "SHOP_NOW" }),
      completeCreative({ ad_index: 2, angleLabel: "Social Proof", headline: "Head 3", primary: "P3", cta: "LEARN_MORE" }),
    ];
    const out = bridgeCohortToRows(creatives);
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
    const out = bridgeCohortToRows(creatives);
    expect(out.experiments[0].hooks).toBeUndefined();
    expect(out.experiments[0].headlines).toHaveLength(1);
    expect(out.experiments[0].primary_text).toHaveLength(1);
    expect(out.experiments[0].ctas).toHaveLength(1);
  });

  it("derives angle_id from label using snake_case slug", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Problem / Solution", headline: "H", primary: "P", cta: "X" }),
    ];
    const out = bridgeCohortToRows(creatives);
    expect(out.experiments[0].angle_id).toBe("problem_solution");
  });

  it("keys ad_set_id_local by ad set, not ad_index — no planData collapses to set 0", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H", primary: "P", cta: "X", asset: "asset-A", role: "cold", placements: ["feed"] }),
      completeCreative({ ad_index: 1, angleLabel: "Benefit", headline: "H2", primary: "P2", cta: "X", asset: "asset-B", role: "retargeting", placements: null }),
    ];
    const out = bridgeCohortToRows(creatives);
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
    for (const ad of bridgeCohortToRows(creatives, planData).adsPerExperimentIndex.flat()) {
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
    const out = bridgeCohortToRows(creatives);
    expect(out.experiments).toHaveLength(1);
    expect(out.experiments[0].angle_id).toBe("benefit");
  });
});

describe("persistBridge (I/O)", () => {
  function makeSupabase({ insertedExperiments, assetRows = [], priorExperiments = [] }) {
    const calls = { experiments: null, generatedAds: null, generatedAdsWipeIds: null };
    return {
      from: (table) => {
        if (table === "generated_ads") {
          return {
            // Wipe path: delete().in("experiment_id", ids).eq("user_id", uid)
            delete: () => ({
              in: (_col, ids) => {
                calls.generatedAdsWipeIds = ids;
                return { eq: () => Promise.resolve({ error: null }) };
              },
            }),
            insert: (rows) => {
              calls.generatedAds = rows;
              return Promise.resolve({ error: null });
            },
          };
        }
        if (table === "creative_experiments") {
          return {
            // Prior-experiments lookup: select("id").eq("plan_id").eq("user_id")
            select: () => ({
              eq: () => ({
                eq: () => Promise.resolve({ data: priorExperiments, error: null }),
              }),
            }),
            delete: () => ({
              eq: () => ({
                eq: () => Promise.resolve({ error: null }),
              }),
            }),
            insert: (rows) => {
              calls.experiments = rows;
              return {
                select: () => Promise.resolve({
                  data: insertedExperiments,
                  error: null,
                }),
              };
            },
          };
        }
        if (table === "assets") {
          return {
            select: () => ({
              eq: () => ({
                in: () => Promise.resolve({ data: assetRows, error: null }),
              }),
            }),
          };
        }
        return {};
      },
      storage: {
        from: () => ({
          // assets bucket is private → bridge resolves signed URLs (order-aligned).
          createSignedUrls: (paths) => ({
            data: paths.map((path) => ({ signedUrl: `https://cdn/${path}`, path, error: null })),
            error: null,
          }),
        }),
      },
      _calls: calls,
    };
  }

  it("inserts one experiment per angle and one generated_ad per cohort row with resolved image_url", async () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H1", primary: "P1", cta: "SHOP_NOW", asset: "asset-A" }),
      completeCreative({ ad_index: 1, angleLabel: "Promo", headline: "H2", primary: "P2", cta: "LEARN_MORE", asset: "asset-B" }),
    ];
    const supabase = makeSupabase({
      insertedExperiments: [
        { id: "exp-1", angle_id: "benefit" },
        { id: "exp-2", angle_id: "promo" },
      ],
      assetRows: [
        { id: "asset-A", storage_path: "u1/a.jpg", file_name: "a.jpg" },
        { id: "asset-B", storage_path: "u1/b.jpg", file_name: "b.jpg" },
      ],
    });
    const result = await persistBridge({ supabase, userId: "u1", planId: "p1", creatives });
    expect(result.experiment_count).toBe(2);
    expect(result.ad_count).toBe(2);

    const ads = supabase._calls.generatedAds;
    expect(ads).toHaveLength(2);
    expect(ads[0].experiment_id).toBe("exp-1");
    expect(ads[0].image_url).toBe("https://cdn/u1/a.jpg");
    expect(ads[1].experiment_id).toBe("exp-2");
    expect(ads[1].image_url).toBe("https://cdn/u1/b.jpg");
  });

  it("returns zeros when no creatives are complete", async () => {
    const supabase = makeSupabase({ insertedExperiments: [] });
    const result = await persistBridge({
      supabase,
      userId: "u1",
      planId: "p1",
      creatives: [{ ad_index: 0, angle: null }],
    });
    expect(result).toEqual({ experiment_count: 0, ad_count: 0 });
  });

  // generated_ads has no plan_id column — it links to a plan only through
  // experiment_id.
  it("does not write plan_id onto generated_ads rows", async () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H1", primary: "P1", cta: "SHOP_NOW", asset: "asset-A" }),
    ];
    const supabase = makeSupabase({
      insertedExperiments: [{ id: "exp-1", angle_id: "benefit" }],
      assetRows: [{ id: "asset-A", storage_path: "u1/a.jpg", file_name: "a.jpg" }],
    });
    await persistBridge({ supabase, userId: "u1", planId: "p1", creatives });
    const ads = supabase._calls.generatedAds;
    expect(ads).toHaveLength(1);
    expect(ads[0]).not.toHaveProperty("plan_id");
    expect(ads[0].experiment_id).toBe("exp-1");
  });

  it("wipes prior generated_ads by experiment_id (not plan_id) on re-approve", async () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H1", primary: "P1", cta: "SHOP_NOW", asset: "asset-A" }),
    ];
    const supabase = makeSupabase({
      insertedExperiments: [{ id: "exp-new", angle_id: "benefit" }],
      assetRows: [{ id: "asset-A", storage_path: "u1/a.jpg", file_name: "a.jpg" }],
      priorExperiments: [{ id: "exp-old-1" }, { id: "exp-old-2" }],
    });
    await persistBridge({ supabase, userId: "u1", planId: "p1", creatives });
    expect(supabase._calls.generatedAdsWipeIds).toEqual(["exp-old-1", "exp-old-2"]);
  });
});

describe("bridgeCohortToRows — carousel", () => {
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
    const out = bridgeCohortToRows([carousel]);
    expect(out.experiments).toHaveLength(1);
    const ad = out.adsPerExperimentIndex[0][0];
    expect(ad.media_type).toBe("carousel");
    expect(ad.cards).toHaveLength(2);
    expect(ad.cards[0].headline).toBe("One");
  });

  it("an image creative gets media_type image and null cards", () => {
    const image = completeCreative({ ad_index: 0, angleLabel: "Benefit", headline: "H", primary: "P", cta: "SHOP_NOW" });
    const ad = bridgeCohortToRows([image]).adsPerExperimentIndex[0][0];
    expect(ad.media_type).toBe("image");
    expect(ad.cards).toBe(null);
  });
});

describe("bridgeCohortToRows — text placement", () => {
  const base = { ad_index: 0, angleLabel: "Problem-aware", headline: "H", primary: "P", cta: "SHOP_NOW" };

  it("carries the owner's per-ad answer through to the push", () => {
    const ruled = { setting: true, decided_by: "user", reason: null };
    const { adsPerExperimentIndex } = bridgeCohortToRows([
      { ...completeCreative(base), text_placement: ruled },
    ]);
    expect(adsPerExperimentIndex[0][0].text_placement).toEqual(ruled);
  });

  // ⚠️ An ad nobody ruled on carries null, NOT false — push reads that as "fall
  // back to the plan, then to the copy". Sending false would silently pin every
  // untouched ad to off and strand the whole decision.
  it("leaves an unruled ad unruled", () => {
    const { adsPerExperimentIndex } = bridgeCohortToRows([completeCreative(base)]);
    expect(adsPerExperimentIndex[0][0].text_placement).toBeNull();
  });
});
