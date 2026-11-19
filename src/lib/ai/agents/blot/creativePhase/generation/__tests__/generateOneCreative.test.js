/**
 * The campaign build draws only what the one writer wrote (migration item 6, 2026-10-05): a v2 ad
 * goes to renderV2Creative, an ad with no v2 idea is never drawn, and the owner's own finished
 * image is never redrawn.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const renderV2Creative = vi.fn();
const generateSingleAd = vi.fn();
vi.mock("@/lib/ads/creative/v2/render/renderV2Creative", () => ({ renderV2Creative: (...a) => renderV2Creative(...a) }));
vi.mock("../generateSingleAd", () => ({ generateSingleAd: (...a) => generateSingleAd(...a) }));
vi.mock("@/lib/ai/shared/productImages", () => ({ fetchProductGrounding: async () => ({ image_url: "https://cat/product.png" }) }));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({ resolveBrandLogoUrl: async () => null }));
vi.mock("@/services/brand/businessFacts", () => ({ loadCustomerQuotes: async () => [] }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("@/lib/billing/usageContext", () => ({ runWithUsageMeter: (_s, fn) => fn() }));

const { generateOneCreative, sameImage } = await import("../generateOneCreative");

const v2Angle = { label: "Half the cost", hook: "Half.", design: { picture: "A receipt torn in half", image_prompt: "A receipt torn in half.", format: "f" } };
const base = { ctx: {}, supabase: {}, userId: "u", plan: { plan_data: { objective: "OUTCOME_SALES" } }, adIndex: 0, creativeCtx: { business: { name: "Acme" } } };

beforeEach(() => {
  renderV2Creative.mockReset().mockResolvedValue({ imageResult: { ok: true, url: "https://fal/x.png" }, instruction: "[creative v2]" });
  generateSingleAd.mockReset().mockResolvedValue({ headline: "h" });
});

describe("generateOneCreative", () => {
  it("draws a written ad on the product photo", async () => {
    const out = await generateOneCreative({ ...base, angle: v2Angle });
    expect(out.imageResult.url).toBe("https://fal/x.png");
    expect(renderV2Creative.mock.calls[0][0].productUrls).toEqual(["https://cat/product.png"]);
  });

  it("never draws an ad the writer has not written", async () => {
    expect(await generateOneCreative({ ...base, angle: { label: "Old angle", hook: "Old." } })).toEqual({ error: "not_written" });
    expect(renderV2Creative).not.toHaveBeenCalled();
  });

  it("runs the owner's own finished image as it is, with copy", async () => {
    const out = await generateOneCreative({ ...base, angle: { label: "x" }, useImageAsIs: true, productImageUrls: ["https://own/ad.png"] });
    expect(out.imageResult.url).toBe("https://own/ad.png");
    expect(renderV2Creative).not.toHaveBeenCalled();
    expect(generateSingleAd).toHaveBeenCalledTimes(1);
  });

  it("copies a reference with the product, never the reference as the product", async () => {
    await generateOneCreative({ ...base, angle: v2Angle, referenceAdUrls: ["https://cat/product.png?token=b"], replicateExactly: true });
    const args = renderV2Creative.mock.calls[0][0];
    expect(args.reference).toEqual({ url: "https://cat/product.png?token=b", mode: "exact" });
    expect(args.productUrls).toEqual([]);
  });

  it("knows a re-signed url is the same image", () => {
    expect(sameImage("https://s/a.png?token=1", "https://s/a.png?token=2")).toBe(true);
    expect(sameImage("https://s/a.png", "https://s/b.png")).toBe(false);
  });
});
