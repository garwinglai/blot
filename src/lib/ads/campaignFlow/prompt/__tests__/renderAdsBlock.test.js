import { describe, it, expect } from "vitest";
import { renderAdsBlock } from "../renderAdsBlock";

const ad = (angle, n, over = {}) => ({ angle, hook: `Hook ${n}`, primary_text: `Primary ${n}`, headline: `Headline ${n}`, creative_source: "generate", asset_id: null, ...over });
const record = (strategy) => ({ version: 2, current: 1, versions: [{ n: 1, strategy }] });

describe("renderAdsBlock", () => {
  it("puts every ad's full copy under its angle, numbered from 1", () => {
    const block = renderAdsBlock(record({ offer: null, ads: [ad("Bleeding budget", 1), ad("Agency-level", 2), ad("bleeding budget ", 3)] }));
    expect(block).toBe([
      "No offer on these ads.", "",
      "**Angle 1: Bleeding budget**", "",
      "**Ad 1**", "- Hook: Hook 1", "- Primary text: Primary 1", "- Headline: Headline 1", "",
      "**Ad 3**", "- Hook: Hook 3", "- Primary text: Primary 3", "- Headline: Headline 3", "",
      "**Angle 2: Agency-level**", "",
      "**Ad 2**", "- Hook: Hook 2", "- Primary text: Primary 2", "- Headline: Headline 2",
    ].join("\n"));
  });

  it("shows the offer on the ads it applies to, and their own image as a thumbnail", () => {
    const strategy = {
      offer: { description: "20% off the first order", applies_to_ad_index: 1 },
      ads: [ad("Comfort", 1), ad("Comfort", 2, { creative_source: "owner_asset", asset_id: "a1" })],
    };
    const block = renderAdsBlock(record(strategy), { sharedImages: [{ asset_id: "a1", url: "https://x/a1.png" }] });
    expect(block.match(/- Offer: 20% off the first order/g)).toHaveLength(1);
    expect(block).toContain("**Ad 2**\n- Hook: Hook 2\n- Primary text: Primary 2\n- Headline: Headline 2\n- Offer: 20% off the first order\n- Picture: your finished ad, run as it is ![thumb:your image](https://x/a1.png)");
    expect(block).not.toContain("No offer");
  });

  it("sets the copy the way the build will run it, with no em dashes", () => {
    const block = renderAdsBlock(record({ offer: null, ads: [ad("Pain", 1, { primary_text: "Blot tells you what to kill — you approve every move." })] }));
    expect(block).toContain("- Primary text: Blot tells you what to kill. You approve every move.");
  });

  it("renders nothing without a strategy on record", () => {
    expect(renderAdsBlock(null)).toBe("");
  });
});
