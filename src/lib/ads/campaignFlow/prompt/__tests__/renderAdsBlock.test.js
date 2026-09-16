import { describe, it, expect } from "vitest";
import { renderAdsBlock } from "../renderAdsBlock";

const ad = (angle, n, over = {}) => ({ angle, hook: `Hook ${n}`, primary_text: `Primary ${n}`, headline: `Headline ${n}`, creative_source: "generate", asset_id: null, ...over });
const ctx = (strategy, sharedImages = []) => ({ strategy, sharedImages });
const cards = (text) => JSON.parse(text.match(/```blot-ads\n(.*)\n```/)[1]);

describe("renderAdsBlock", () => {
  it("puts every ad's full copy on a card under its angle, numbered from 1", () => {
    const out = renderAdsBlock(ctx({ offer: null, structure_why: "Two angles.", ads: [ad("Bleeding budget", 1), ad("Agency-level", 2), ad("bleeding budget ", 3)] }));
    expect(out.startsWith("## The 3 ads we'll run\n\nTwo angles.")).toBe(true);
    const { note, angles } = cards(out);
    expect(note).toBe("No offer. These ads run at full price.");
    expect(angles.map((a) => [a.name, a.ads.map((x) => x.label)])).toEqual([["Bleeding budget", ["Ad 1", "Ad 3"]], ["Agency-level", ["Ad 2"]]]);
    expect(angles[0].ads[0]).toMatchObject({ hook: "Hook 1", primary_text: "Primary 1", headline: "Headline 1", offer: null, picture: { text: "A new image, made once you approve its prompt" } });
  });

  it("shows the offer on the ads it applies to, and their own image", () => {
    const strategy = {
      offer: { description: "20% off the first order", applies_to_ad_index: 1 },
      ads: [ad("Comfort", 1), ad("Comfort", 2, { creative_source: "owner_asset", asset_id: "a1" })],
    };
    const { note, angles } = cards(renderAdsBlock(ctx(strategy, [{ asset_id: "a1", url: "https://x/a1.png" }])));
    expect(note).toBeNull();
    expect(angles[0].ads.map((a) => a.offer)).toEqual([null, "20% off the first order"]);
    expect(angles[0].ads[1].picture).toEqual({ text: "Your finished ad, run as it is", image_url: "https://x/a1.png" });
  });

  it("sets the copy the way the build will run it, with no em dashes", () => {
    const { angles } = cards(renderAdsBlock(ctx({ offer: null, ads: [ad("Pain", 1, { primary_text: "Blot tells you what to kill — you approve every move." })] })));
    expect(angles[0].ads[0].primary_text).toBe("Blot tells you what to kill. You approve every move.");
  });

  it("renders nothing without a strategy on record", () => {
    expect(renderAdsBlock(null)).toBe("");
  });
});
