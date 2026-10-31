import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const renderCreative = vi.fn(async () => ({ ok: true, url: "https://img/1.png", width: 1080, height: 1350 }));
vi.mock("@/lib/ads/creative/renderCreative", () => ({ renderCreative }));
const { drawAd } = await import("@/lib/ads/creative/v3/drawAd");

/**
 * ⚠️ EVERY PICTURE IS DRAWN ONCE AND NO MODEL LOOKS AT IT (owner call 2026-10-31, step 6 of the
 * one-agent simplification): "I want to see the quality before adding that extra step." A look on
 * picture builds, a review of layouts and a defect check on layout photographs each redrew once.
 * The words are judged before drawing (judgeClaims); a check on the picture comes back only on evidence.
 */
describe("drawing a picture ad", () => {
  beforeEach(() => renderCreative.mockClear());

  it("makes one image call and ships it", async () => {
    const out = await drawAd({ ad: { image_prompt: "a founder at dawn" }, refs: [{ url: "https://p.png", what: "the product" }], ctx: {}, budgetMs: 120000 });
    expect(renderCreative).toHaveBeenCalledTimes(1);
    expect(renderCreative.mock.calls[0][0]).toMatchObject({ approvedPrompt: "a founder at dawn", imageUrls: ["https://p.png"], timeoutMs: 120000 });
    expect(out).toMatchObject({ url: "https://img/1.png", width: 1080 });
  });

  it("says a failed draw instead of shipping nothing", async () => {
    renderCreative.mockResolvedValueOnce({ ok: false, error: "model down" });
    await expect(drawAd({ ad: { image_prompt: "x" }, ctx: {} })).rejects.toThrow("model down");
  });
});

describe("no model looks at a finished ad", () => {
  const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");
  it("in the picture draw or the layout renderer", () => {
    for (const file of ["lib/ads/creative/v3/drawAd.js", "lib/ads/creative/v2/render/renderV2Creative.js"]) {
      const src = read(file);
      expect(src, file).not.toMatch(/generateObjectWithFallback|reviewAd|renderCreativeChecked|inspectAdImage/);
    }
  });
});
