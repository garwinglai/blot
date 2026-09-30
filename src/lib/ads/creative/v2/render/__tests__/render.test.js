import { describe, it, expect } from "vitest";
import { sizeFor, photoPrompt } from "../renderV2Creative";
import { adHtmlBrief } from "../writeAdHtml";

const ad = (over = {}) => ({ hook: "4am me vs 4am her", design: { format: "before_after", render: "photo", picture: "Split bedroom.", photo: "A bedroom at dawn.", ground: "#1F2E27" }, ...over });

describe("creative v2 render", () => {
  it("sizes the page to the ad's ratio, portrait by default", () => {
    expect(sizeFor("1:1")).toEqual({ width: 1080, height: 1080 });
    expect(sizeFor(undefined)).toEqual({ width: 1080, height: 1350 });
  });

  it("asks the image model for a photograph with no words, the product locked when there is one", () => {
    expect(photoPrompt(ad(), true)).toMatch(/^Use the product from the reference image/);
    expect(photoPrompt(ad(), false)).toBe("A bedroom at dawn. Real photograph, natural light. No text, words or logos anywhere.");
  });

  it("gives the layout only the approved words, and the measured fault on a rewrite", () => {
    const brief = adHtmlBrief({ ad: ad(), brand: { name: "Fernway" }, width: 1080, height: 1350, hasLogo: true, hasPhoto: true, overflow: ['"4am me" runs outside its box or off the canvas'] });
    expect(brief).toContain('exactly and only these: "4am me vs 4am her"');
    expect(brief).toContain("PHOTO_URL");
    expect(brief).toContain("without the name set again");
    expect(brief).toContain('"4am me"');
    expect(brief).toContain("ground is #1F2E27");
    const layout = adHtmlBrief({ ad: ad({ design: { ...ad().design, render: "designed" } }), brand: { name: "Fernway" }, width: 1080, height: 1350, hasLogo: false, hasPhoto: true, hasProduct: true });
    expect(layout).toContain("wherever the layout shows something real");
    expect(layout).not.toContain("PRODUCT_URL. Wherever");
    const bare = adHtmlBrief({ ad: ad({ hook: "" }), brand: { name: "Blot" }, width: 1080, height: 1350, hasLogo: false, hasPhoto: false });
    expect(bare).toContain("No words on the image");
    expect(bare).toContain('Set "Blot" small');
  });
});
