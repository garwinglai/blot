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
    expect(photoPrompt(ad(), false)).toBe("A bedroom at dawn. A real photograph, with real textures, real light and the small imperfections of the moment. No text, words or logos anywhere.");
  });

  it("gives the layout the ad's words, one brand color, and the measured fault on a rewrite", () => {
    const brief = adHtmlBrief({ ad: ad({ headline: "Sleep past sunrise" }), brand: { name: "Fernway", color: "#8FA58A", fonts: ["Fraunces"] }, width: 1080, height: 1350, hasLogo: true, hasPhoto: true, overflow: ['"4am me" runs outside its box or off the canvas'] });
    expect(brief).toContain('Words on the image, exactly: "4am me vs 4am her"');
    expect(brief).toContain('headline "Sleep past sunrise"');
    expect(brief).toContain("Its color is #8FA58A, for a touch or two");
    expect(brief).toContain("Fraunces");
    expect(brief).toContain("PHOTO_URL");
    expect(brief).toContain("without the name set again");
    expect(brief).toContain('"4am me"');
    expect(brief).not.toMatch(/ground is #/);
    const layout = adHtmlBrief({ ad: ad({ design: { ...ad().design, render: "designed" } }), brand: { name: "Fernway" }, width: 1080, height: 1350, hasLogo: false, hasPhoto: true, hasProduct: true });
    expect(layout).toContain("Use it once, large, as the picture");
    expect(layout).not.toContain("PRODUCT_URL. Wherever");
    const bare = adHtmlBrief({ ad: ad({ hook: "" }), brand: { name: "Blot" }, width: 1080, height: 1350, hasLogo: false, hasPhoto: false });
    expect(bare).toContain("No large words on the image");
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
    // Plain numbers a layout made up, and the same kinds when the ad's words carry them.
    expect(inventedOnCanvas("Est. reach 24k. 7.1 kg CO2e. Book a free 15-min call.", words)[0]).toMatch(/"24k".*"7.1".*"15-min"/);
    expect(inventedOnCanvas("4.9 stars. Done in 6-8 weeks. Step 01.", ["4.9 stars from 312 reviews", "6 to 8 weeks"])).toEqual([]);
  });

  it("names an em dash or semicolon the layout drew, and leaves an en dash alone", async () => {
    const { punctuationOnCanvas } = await import("../inventedOnCanvas");
    expect(punctuationOnCanvas("Agencies said no.\nSorry — your budget's too small for us to take on.")[0]).toContain("Sorry");
    expect(punctuationOnCanvas("Fast; simple")).toHaveLength(1);
    expect(punctuationOnCanvas("Cold Traffic – Video 2\nTurn this ad off.")).toEqual([]);
    const { postFrameOnCanvas } = await import("../inventedOnCanvas");
    expect(postFrameOnCanvas("Harbor Kitchen & Bath\nSponsored\nOur last contractor...")).toHaveLength(1);
    expect(postFrameOnCanvas("One crew. One price.")).toEqual([]);
  });

  it("names a placeholder, and stars the ad was never given", async () => {
    const { placeholderOnCanvas } = await import("../inventedOnCanvas");
    expect(placeholderOnCanvas("AGENCY\n$X / month", ["Retainer, every month. Or $1,800, once."])[0]).toContain('"$X"');
    expect(placeholderOnCanvas("★★★★★\nWe got rejected from all the agencies", ["We got rejected from all the agencies"])).toHaveLength(1);
    expect(placeholderOnCanvas("4.9 ★★★★★ 312 reviews", ["4.9 stars from 312 Google reviews"])).toEqual([]);
    expect(placeholderOnCanvas("Xbox", ["Xbox"])).toEqual([]);
    expect(placeholderOnCanvas("Quoted price $ •••,•••", ["The price we quote"])[0]).toContain("placeholder");
  });
});

describe("a price's period", () => {
  it("names a price shown per month, week or hour that the ad never priced that way", async () => {
    const { priceUnitOnCanvas, punctuationOnCanvas } = await import("../inventedOnCanvas");
    expect(priceUnitOnCanvas("Flat $1,800 / month", ["$1,800 flat for one shoot day"])[0]).toContain("$1800 per month");
    expect(priceUnitOnCanvas("$79/mo", ["Blot is $79 a month."])).toEqual([]);
    expect(priceUnitOnCanvas("$1,800 flat", ["$1,800 flat"])).toEqual([]);
    // A dash drawn alone as a bullet is not punctuation.
    expect(punctuationOnCanvas("—\nJuggling subcontractors\n—\nThe price can change")).toEqual([]);
  });
});

describe("quotes on the image", () => {
  it("holds a quote to a customer's exact words and refuses a credit", async () => {
    const { quoteOnCanvas } = await import("../inventedOnCanvas");
    const real = ["We actually got rejected from all the agencies because our ad spend was too little. We decided to try Blot."];
    expect(quoteOnCanvas("“\nWe got rejected from every agency. Our ad spend was too little.", real)[0]).toContain("no customer said it");
    expect(quoteOnCanvas("“We actually got rejected from all the agencies because our ad spend was too little.”", real)).toEqual([]);
    expect(quoteOnCanvas("It sees everything. You decide.\na founder on Blot", real)[0]).toContain("credits a quote");
    expect(quoteOnCanvas("“Spend's too low.” vs “You're in.”", real)).toEqual([]);
    expect(quoteOnCanvas("VERIFIED BLOT CUSTOMER", real)[0]).toContain("credits a quote");
    expect(quoteOnCanvas("A real customer, in their own words.", real)).toEqual([]);
    expect(quoteOnCanvas("Real customer. Verified result.", real)[0]).toContain("credits a quote");
    expect(quoteOnCanvas("“Anything at all said here today.”", null)).toEqual([]);
  });

  it("gives the layout the quotes only when the idea uses a customer's words", async () => {
    const { usesCustomerWords } = await import("../renderV2Creative");
    const q = ["We actually got rejected from all the agencies because our ad spend was too little."];
    expect(usesCustomerWords('A card with the quote "We actually got rejected from all the agencies".', q)).toBe(true);
    expect(usesCustomerWords('Two chats. Left reads "Build my campaign", right reads "Here is a draft".', q)).toBe(false);
  });
});

describe("the layout reply", () => {
  it("is the page even when the reply ran out before its closing fence", async () => {
    const { pick } = await import("../writeAdHtml");
    expect(pick("Here it is\n```html\n<html><body>Hi</body></html>\n```\nDone")).toBe("<html><body>Hi</body></html>");
    expect(pick("```html\n<html><body><div>cut off")).toBe("<html><body><div>cut off");
  });
});

describe("a dropped connection", () => {
  it("is tried once more, and any other failure is not", async () => {
    const { onceMoreOnReset } = await import("../onceMoreOnReset");
    let n = 0;
    const flaky = () => { n += 1; if (n === 1) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_SOCKET" } }); return "ok"; };
    expect(await onceMoreOnReset(flaky, { waitMs: 0 })).toBe("ok");
    await expect(onceMoreOnReset(() => { throw new Error("422 bad image"); }, { waitMs: 0 })).rejects.toThrow("422");
  });
});

describe("a screen in a photograph (live test 2026-10-02)", () => {
  it("is asked for switched off, since the layout draws what a screen says", async () => {
    const { photoPrompt } = await import("../renderV2Creative");
    expect(photoPrompt({ design: { photo: "A wooden desk at dawn, coffee, a phone beside it." } }, false)).toMatch(/Every screen in it is switched off and dark\./);
    expect(photoPrompt({ design: { photo: "A wool sneaker on a mossy rock." } }, false)).not.toMatch(/screen/);
  });
});
