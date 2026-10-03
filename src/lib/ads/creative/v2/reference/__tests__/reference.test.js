/**
 * An ad the owner gives to build from (migration item 4, owner call 2026-10-03): "exact" keeps the
 * layout and look with their words and product; "like" keeps the structure and feel and changes
 * what is in it. The reference's own words never carry over.
 */
import { describe, it, expect } from "vitest";
import { referenceBlock, copiesReference, deviceInPhoto, SCREEN_LINE } from "../referenceBrief";
import { adWriterPrompt } from "../../writeAdIdeas";
import { adHtmlBrief } from "../../render/writeAdHtml";
import { photoPrompt } from "../../render/renderV2Creative";
import { aspectFor } from "@/lib/ai/agents/blot/imageTools/replicateAd";

const read = { kind: "product hero", layout: "Huge serif line top, product centered, price small bottom", look: "Black ground, cream type", photo: "Bottle on a plinth, hard side light", shows: "One serum bottle on a plinth", words: ["Glow like you mean it.", "$38"] };

describe("the writer's brief", () => {
  it("names the mode and the reference's facts, and keeps its words out", () => {
    const exact = referenceBlock({ mode: "exact", read });
    expect(exact).toMatch(/^\[THE AD TO FOLLOW\]/);
    expect(exact).toMatch(/Layout: Huge serif line top/);
    expect(exact).toMatch(/exactly like this ad: the same kind of ad, the same layout and look/);
    expect(exact).toMatch(/belong to someone else and never appear/);
    expect(referenceBlock({ mode: "like", read })).toMatch(/change what is in it, so the picture need not show the same items/);
    expect(referenceBlock(null)).toBeNull();
  });

  it("reaches the writer, with a screenshot line when there is one", () => {
    const prompt = adWriterPrompt({ kind: "chat", research: { sections: {} }, reference: { mode: "like", read }, screen: true });
    expect(prompt).toContain("[THE AD TO FOLLOW]");
    expect(prompt).toContain(SCREEN_LINE);
  });

  it("sends back an idea that sets the reference's own words", () => {
    expect(copiesReference([{ on_image_words: "Glow like you mean it" }], read)[0]).toMatch(/reference ad's own words/);
    expect(copiesReference([{ on_image_words: "Wool. Not plastic." }], read)).toEqual([]);
    expect(copiesReference([{ on_image_words: "Glow like you mean it" }], null)).toEqual([]);
  });
});

describe("the drawing step", () => {
  const ad = { label: "a", hook: "Wool. Not plastic.", design: { format: "hero", picture: "A shoe", render: "photo" } };
  const base = { ad, brand: { name: "Allbirds" }, width: 1080, height: 1350, hasLogo: true, hasPhoto: true };

  it("follows the attached ad by mode, and places a screenshot as the real image", () => {
    expect(adHtmlBrief({ ...base, reference: { url: "https://r", mode: "exact" } })).toMatch(/Rebuild its layout and look exactly/);
    expect(adHtmlBrief({ ...base, reference: { url: "https://r", mode: "like" } })).toMatch(/Keep its structure and its look and feel/);
    expect(adHtmlBrief(base)).not.toMatch(/attached/);
    const screen = adHtmlBrief({ ...base, hasScreen: true });
    expect(screen).toMatch(/screenshot is at SCREEN_URL/);
    expect(screen).toMatch(/The only images are PHOTO_URL, LOGO_URL, SCREEN_URL/);
  });

  it("keeps a person's likeness rather than calling them the product", () => {
    expect(photoPrompt({ design: { photo: "A founder at a desk" } }, true, true)).toMatch(/^Feature the person from the reference image/);
    expect(photoPrompt({ design: { photo: "A shoe" } }, true)).toMatch(/^Use the product/);
  });

  it("draws in the still shape nearest the reference's", () => {
    expect(aspectFor("1:1")).toBe("1:1");
    expect(aspectFor("16:9")).toBe("1:1");
    expect(aspectFor("9:16")).toBe("4:5");
    expect(aspectFor(null)).toBe("4:5");
  });
});

describe("fitting the device to the screenshot (trial 2026-10-03)", () => {
  it("reads the shape, and the layout picks a device it fills", async () => {
    const { shapeOf } = await import("../../render/renderV2Creative");
    expect([shapeOf("16:9"), shapeOf("9:16"), shapeOf("1:1"), shapeOf(null)]).toEqual(["landscape", "portrait", "square", null]);
    const ad = { label: "a", hook: "h", design: { format: "f", picture: "p", render: "designed" } };
    expect(adHtmlBrief({ ad, brand: { name: "Blot" }, width: 1080, height: 1350, hasScreen: true, screenShape: "landscape" })).toMatch(/It is wide, so show it in a laptop, a browser window or a phone turned sideways/);
  });

  it("sends back a photograph that holds its own device, only when a screenshot was given", () => {
    const ads = [{ photo: "A wooden desk. A phone is centred in frame." }, { photo: "A wooden desk in morning light." }];
    const faults = deviceInPhoto(ads, true);
    expect(faults).toHaveLength(1);
    expect(faults[0]).toMatch(/Idea 1's photograph holds a phone/);
    expect(deviceInPhoto(ads, false)).toEqual([]);
    expect(deviceInPhoto([{ photo: "A phone-snapshot of a wooden desk and a coffee cup. No text, logos or screens anywhere." }], true)).toEqual([]);
  });

  it("asks for sizes in words when following a reference", () => {
    expect(referenceBlock({ mode: "like", read })).toMatch(/never in numbers/);
  });
});

describe("a picture laid out like a reference (trial 2026-10-03)", () => {
  it("reads a share of the frame as layout, not a number the ad says, and still catches a real one", async () => {
    const { checkV2Concepts, withoutLayoutShares } = await import("@/lib/ads/campaignFlow/strategy/checkAdCopy");
    expect(withoutLayoutShares("Bottom 45% of the frame: cards. The top ~45% holds the headline.")).not.toMatch(/%/);
    const concept = (picture, hook = "Your campaigns, reviewed by 9am.") => ({ id: "1", hook, design: { picture, render: "designed", photo: null }, draft: { headline: "h", primary_text: "p", description: "d", cta: "SIGN_UP" } });
    expect(checkV2Concepts([concept("Bottom 45% of the frame: stacked cards.")], { sections: {} }).join(" ")).not.toMatch(/45%/);
    expect(checkV2Concepts([concept('A pill reads "Increase 45%".')], { sections: {} }).join(" ")).toMatch(/45%/);
    expect(checkV2Concepts([concept('A two-line hero headline in very large, heavy navy rounded sans-serif reading "Your campaigns, reviewed by 9am." Cards below.')], { sections: {} }).join(" ")).not.toMatch(/already says it/);
  });
});
