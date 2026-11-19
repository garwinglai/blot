import { describe, it, expect, vi, beforeEach } from "vitest";

const drawAd = vi.fn();
vi.mock("@/lib/ads/creative/v3/drawAd", () => ({ drawAd: (...a) => drawAd(...a) }));
const { renderV2Creative, adImages } = await import("../renderV2Creative");
const { namedImages } = await vi.importActual("@/lib/ads/creative/v3/drawAd");

const ad = { hook: "Lighter.\nLasts all day.", design: { format: "product close-up", picture: "The shoe with two labels.", image_prompt: 'The shoe on a wooden floor, labelled "Lighter." and "Lasts all day."' } };

beforeEach(() => {
  drawAd.mockReset().mockResolvedValue({ url: "https://fal/ad.png", width: 1856, height: 2304, seconds: { draw: 30, look: 20, fix: 0 }, fix: "", kept: "first", still: [] });
});

describe("one drawing route: the image model, for every ad (owner call 2026-11-19)", () => {
  it("names each image by what it is for, in the order the model gets them", () => {
    const refs = adImages({ productUrls: ["p"], screenUrl: "s", reference: { url: "r", mode: "exact" }, logoUrl: "l", brandName: "Blot" });
    expect(refs.map((r) => r.url)).toEqual(["p", "s", "r", "l"]);
    expect(refs[0].what).toMatch(/^the product, to show exactly as it looks/);
    expect(refs[1].what).toMatch(/screenshot, the one screen in the ad, shown exactly as it is/);
    expect(refs[2]).toMatchObject({ follow: true });
    // Its look, never its scene (dogfood 2026-11-19: its man and garden came back in a kitchen ad).
    expect(refs[2].what).toMatch(/^an ad to follow exactly for its layout and look only, never its people, place, objects/);
    expect(refs[3].what).toBe("the Blot logo, as it is");
    expect(adImages({ reference: { url: "r", mode: "like" } })[0].what).toMatch(/^an ad to follow loosely/);
    // A headshot is a person to keep, not a product.
    expect(adImages({ productUrls: ["face"], person: true })[0].what).toMatch(/^the person to feature, their face and likeness/);
  });

  it("tells the image model which image is which, the ad being fixed first when it edits", () => {
    const refs = [{ url: "p", what: "the product" }, { url: "l", what: "the logo" }];
    expect(namedImages(refs)).toBe("The images given: image 1 is the product; image 2 is the logo.");
    expect(namedImages(refs, { editing: true })).toBe("The images given: image 1 is the ad to edit; image 2 is the product; image 3 is the logo.");
    expect(namedImages([])).toBe("");
  });

  it("draws the writer's prompt with the words it should read, and says what the look still sees", async () => {
    drawAd.mockResolvedValueOnce({ url: "https://fal/ad.png", seconds: { draw: 30, look: 20, fix: 25 }, fix: "Respell 'merino'", kept: "fix", still: ["The logo is small"] });
    const out = await renderV2Creative({ ad, productUrls: ["https://cat/shoe.png"], logoUrl: "https://cdn/logo.png", brandName: "Allbirds", research: { sections: { brand: {} } } });
    const args = drawAd.mock.calls[0][0];
    expect(args.ad).toEqual({ image_prompt: ad.design.image_prompt, on_image: ad.hook });
    expect(args.refs.map((r) => r.url)).toEqual(["https://cat/shoe.png", "https://cdn/logo.png"]);
    expect(out.imageResult).toMatchObject({ ok: true, url: "https://fal/ad.png" });
    expect(out.still).toEqual(["The logo is small"]);
    expect(out.log).toMatchObject({ total_s: 75, fixed_for: "Respell 'merino'", kept: "fix" });
    expect(out.instruction).toContain(ad.design.image_prompt);
  });

  it("hands back a failed drawing as a failure, never a picture", async () => {
    drawAd.mockRejectedValueOnce(new Error("fal 422"));
    const out = await renderV2Creative({ ad });
    expect(out.imageResult).toEqual({ ok: false, error: "fal 422" });
    expect(out.still).toEqual([]);
  });
});
