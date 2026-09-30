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

describe("numbers the layout added", () => {
  it("names a figure on the canvas that the ad's own words never had, and nothing else", async () => {
    const { inventedOnCanvas } = await import("../inventedOnCanvas");
    const words = ["Work. Travel. Weekend. One shoe.", "The shoe with three short lines beneath."];
    expect(inventedOnCanvas("Work. Travel. Weekend. One shoe. $110 MERINO WOOL RUNNER", words)[0]).toContain('"$110"');
    expect(inventedOnCanvas("Agency-level ads for $79 a month", ["Agency-level ads for $79 a month"])).toEqual([]);
    expect(inventedOnCanvas("anything $5", null)).toEqual([]);
    // The product's own price is a fact the render is handed, so a true "$98" stays.
    expect(inventedOnCanvas("One shoe. $98", [...words, "$98.00"])).toEqual([]);
  });

  it("names an em dash or semicolon the layout drew, and leaves an en dash alone", async () => {
    const { punctuationOnCanvas } = await import("../inventedOnCanvas");
    expect(punctuationOnCanvas("Agencies said no.\nSorry — your budget's too small for us to take on.")[0]).toContain("Sorry");
    expect(punctuationOnCanvas("Fast; simple")).toHaveLength(1);
    expect(punctuationOnCanvas("Cold Traffic – Video 2\nTurn this ad off.")).toEqual([]);
  });
});
