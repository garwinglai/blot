import { describe, it, expect, vi, beforeEach } from "vitest";

const renderCreative = vi.fn();
const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ads/creative/renderCreative", () => ({ renderCreative: (...a) => renderCreative(...a) }));
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: (...a) => generateObjectWithFallback(...a) }));
vi.mock("@/services/fal/rasterizeForModel", async (orig) => ({ ...(await orig()), rasterizeVectorUrl: async () => "data:image/png;base64,AAAA" }));
const { drawAd, refsForTheLook } = await import("../drawAd");

const ad = { image_prompt: "a shoe", on_image: "8am to 8pm." };
const research = { sections: {} };
const refs = [{ url: "https://cdn/shoe.jpg", what: "the product" }, { url: "https://cdn/Allbirds_logo.svg?token=x", what: "the logo" }];
const imagesSent = (call) => call[1].messages[0].content.filter((c) => c.type === "image").map((c) => String(c.image));

beforeEach(() => {
  renderCreative.mockReset().mockResolvedValue({ ok: true, url: "https://fal/ad.png" });
  generateObjectWithFallback.mockReset();
});

describe("the look after drawing (dogfood 2026-10-28: an SVG logo silenced every Allbirds look)", () => {
  it("renders an SVG reference to PNG, and leaves out one that cannot be rendered", async () => {
    const read = await refsForTheLook(refs);
    expect(read.map((r) => r.url)).toEqual(["https://cdn/shoe.jpg", "data:image/png;base64,AAAA"]);
    expect(await refsForTheLook(refs, { rasterize: async () => null })).toEqual([refs[0]]);
  });

  it("sends the look the rendered logo, never the SVG", async () => {
    generateObjectWithFallback.mockResolvedValue({ object: { broken: [], fix: "", in_the_words: false } });
    await drawAd({ ad, research, refs, ctx: {} });
    expect(imagesSent(generateObjectWithFallback.mock.calls[0]).some((u) => u.includes(".svg"))).toBe(false);
  });

  it("tries a failed look again on the ad alone instead of reading it as nothing broken", async () => {
    generateObjectWithFallback
      .mockRejectedValueOnce(new Error("The file format is invalid or unsupported"))
      .mockResolvedValueOnce({ object: { broken: ["a pasted-on band"], fix: "blend the band", in_the_words: false } })
      .mockResolvedValue({ object: { broken: [], fix: "", in_the_words: false } });
    const out = await drawAd({ ad, research, refs, ctx: {} });
    expect(imagesSent(generateObjectWithFallback.mock.calls[1])).toEqual(["https://fal/ad.png"]);
    expect(out.broken).toEqual(["a pasted-on band"]);
    expect(out.kept).toBe("fix");
  });

  it("says when a picture could not be checked at all, and never ships an unchecked fix", async () => {
    generateObjectWithFallback.mockRejectedValue(new Error("down"));
    const out = await drawAd({ ad, research, refs, ctx: {} });
    expect(out.kept).toBe("first");
    expect(out.still.join(" ")).toMatch(/could not be checked/);
  });
});

describe("the size a picture ad is drawn at (owner call 2026-11-04)", () => {
  it("asks for 2K, the first draw and a fix alike", async () => {
    generateObjectWithFallback.mockResolvedValueOnce({ object: { broken: ["the logo is blurred"], fix: "Sharpen the logo.", in_the_words: false } })
      .mockResolvedValueOnce({ object: { broken: [], fix: "", in_the_words: false } });
    await drawAd({ ad, research, refs: [refs[0]], ctx: {} });
    expect(renderCreative.mock.calls.map((c) => c[0].resolution)).toEqual(["2K", "2K"]);
  });
});
