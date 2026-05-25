/**
 * Tests for the cohort → experiments + generated_ads bridge.
 *
 * Pure function bridgeCohortToRows() is the priority — that's the actual
 * transform Meta push depends on. persistBridge() is the I/O wrapper; we
 * spot-check a couple of paths with mocked supabase.
 */

import { describe, it, expect, vi } from "vitest";
import { bridgeCohortToRows, persistBridge } from "../bridgeToExperiments";

function completeCreative({ ad_index, angleLabel, hook, headline, primary, cta, asset = "asset-1", role = "cold", placements = null }) {
  return {
    ad_index,
    ad_set_role: role,
    angle: { label: angleLabel },
    hook,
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
  it("returns empty when no creatives are complete", () => {
    const incomplete = [{ ad_index: 0, angle: null, hook: null }];
    const out = bridgeCohortToRows(incomplete);
    expect(out.experiments).toEqual([]);
    expect(out.adsPerExperimentIndex).toEqual([]);
  });

  it("groups ads by angle into one experiment per angle", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", hook: "h1", headline: "Head 1", primary: "P1", cta: "SHOP_NOW" }),
      completeCreative({ ad_index: 1, angleLabel: "Benefit", hook: "h2", headline: "Head 2", primary: "P2", cta: "SHOP_NOW" }),
      completeCreative({ ad_index: 2, angleLabel: "Social Proof", hook: "h3", headline: "Head 3", primary: "P3", cta: "LEARN_MORE" }),
    ];
    const out = bridgeCohortToRows(creatives);
    expect(out.experiments).toHaveLength(2);
    expect(out.adsPerExperimentIndex).toHaveLength(2);

    const benefitExp = out.experiments.find((e) => e.angle_id === "benefit");
    expect(benefitExp.hooks.map((h) => h.text)).toEqual(["h1", "h2"]);
    expect(benefitExp.headlines.map((h) => h.text)).toEqual(["Head 1", "Head 2"]);
    expect(benefitExp.ctas.map((c) => c.text)).toEqual(["SHOP_NOW"]); // deduped

    const socialExp = out.experiments.find((e) => e.angle_id === "social_proof");
    expect(socialExp.hooks.map((h) => h.text)).toEqual(["h3"]);
  });

  it("dedupes hooks/headlines/primary_text/ctas across ads in an angle", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", hook: "same hook", headline: "Same", primary: "Same body", cta: "SHOP_NOW" }),
      completeCreative({ ad_index: 1, angleLabel: "Benefit", hook: "same hook", headline: "Same", primary: "Same body", cta: "SHOP_NOW" }),
    ];
    const out = bridgeCohortToRows(creatives);
    expect(out.experiments[0].hooks).toHaveLength(1);
    expect(out.experiments[0].headlines).toHaveLength(1);
    expect(out.experiments[0].primary_text).toHaveLength(1);
    expect(out.experiments[0].ctas).toHaveLength(1);
  });

  it("derives angle_id from label using snake_case slug", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Problem / Solution", hook: "h", headline: "H", primary: "P", cta: "X" }),
    ];
    const out = bridgeCohortToRows(creatives);
    expect(out.experiments[0].angle_id).toBe("problem_solution");
  });

  it("attaches metadata.ad_set_id_local + placements + asset_id to each ad", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", hook: "h", headline: "H", primary: "P", cta: "X", asset: "asset-A", role: "cold", placements: ["feed"] }),
      completeCreative({ ad_index: 1, angleLabel: "Benefit", hook: "h2", headline: "H2", primary: "P2", cta: "X", asset: "asset-B", role: "retargeting", placements: null }),
    ];
    const out = bridgeCohortToRows(creatives);
    const ads = out.adsPerExperimentIndex[0];
    expect(ads[0]).toMatchObject({ asset_id: "asset-A", ad_set_id_local: "local_cold_0", placements: ["feed"], angle_id: "benefit" });
    expect(ads[1]).toMatchObject({ asset_id: "asset-B", ad_set_id_local: "local_retargeting_1", placements: null });
  });

  it("excludes incomplete ads from the bridge output", () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", hook: "h", headline: "H", primary: "P", cta: "X" }),
      { ad_index: 1, angle: { label: "Promo" }, hook: null, asset_id: null, cta: null, copy: { primary_texts: [], headlines: [] } },
    ];
    const out = bridgeCohortToRows(creatives);
    expect(out.experiments).toHaveLength(1);
    expect(out.experiments[0].angle_id).toBe("benefit");
  });
});

describe("persistBridge (I/O)", () => {
  function makeSupabase({ insertedExperiments, assetRows = [] }) {
    const calls = { deletes: [], experiments: null, generatedAds: null };
    return {
      from: (table) => {
        if (table === "generated_ads") {
          return {
            delete: () => ({
              eq: () => ({
                eq: () => Promise.resolve({ error: null }),
              }),
            }),
            insert: (rows) => {
              calls.generatedAds = rows;
              return Promise.resolve({ error: null });
            },
          };
        }
        if (table === "creative_experiments") {
          return {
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
          getPublicUrl: (path) => ({ data: { publicUrl: `https://cdn/${path}` } }),
        }),
      },
      _calls: calls,
    };
  }

  it("inserts one experiment per angle and one generated_ad per cohort row with resolved image_url", async () => {
    const creatives = [
      completeCreative({ ad_index: 0, angleLabel: "Benefit", hook: "h1", headline: "H1", primary: "P1", cta: "SHOP_NOW", asset: "asset-A" }),
      completeCreative({ ad_index: 1, angleLabel: "Promo", hook: "h2", headline: "H2", primary: "P2", cta: "LEARN_MORE", asset: "asset-B" }),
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
});
