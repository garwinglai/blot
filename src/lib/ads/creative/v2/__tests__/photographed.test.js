import { describe, it, expect } from "vitest";
import { photographsEveryAd, photoLine } from "../photographed";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { adWriterPrompt } from "../writeAdIdeas";

const brand = (industry, description) => ({ sections: { brand: { business: { industry, description } } } });
const CHOCOLATE = brand("Food & Beverage", "UNREAL makes better-for-you chocolate snacks.");
const SOFTWARE = brand("Software", "A SaaS dashboard for agencies.");
const FLORIST = brand("Professional Services", "Event florals studio in Atlanta.");

// Production test 3 (2026-10-10): two ingredient lists side by side, no photograph.
const concept = (photo) => ({
  hook: "READ IT.", idea: "",
  design: { format: "comparison", picture: "Two panels side by side: a short ingredient list and a long one.", render: "designed", photo },
  draft: {},
});
const photoFault = (faults) => faults.filter((f) => f.includes("has no photograph"));

describe("every ad for a product or a service is photographed", () => {
  it("knows a product or a service from software, and stays off when the kit says nothing", () => {
    expect(photographsEveryAd(CHOCOLATE)).toBe(true);
    expect(photographsEveryAd(FLORIST)).toBe(true);
    expect(photographsEveryAd(SOFTWARE)).toBe(false);
    expect(photographsEveryAd({ sections: { brand: { business: {} } } })).toBe(false);
    expect(photographsEveryAd(null)).toBe(false);
  });

  it("sends back a product ad set all in type", () => {
    expect(photoFault(checkV2Concepts([concept(null)], CHOCOLATE))).toHaveLength(1);
    expect(photoFault(checkV2Concepts([concept("The cup beside a generic one on a counter.")], CHOCOLATE))).toHaveLength(0);
  });

  it("leaves software, a reference to follow and a picture not being redrawn alone", () => {
    expect(photoFault(checkV2Concepts([concept(null)], SOFTWARE))).toHaveLength(0);
    expect(photoFault(checkV2Concepts([concept(null)], CHOCOLATE, { photoOptional: true }))).toHaveLength(0);
  });

  it("tells the writer, except when it follows the owner's reference", () => {
    expect(adWriterPrompt({ kind: "chat", research: CHOCOLATE })).toContain(photoLine(CHOCOLATE));
    expect(adWriterPrompt({ kind: "chat", research: SOFTWARE })).not.toContain("[THE PICTURE]");
    expect(adWriterPrompt({ kind: "chat", research: CHOCOLATE, reference: { mode: "like", read: null } })).not.toContain("[THE PICTURE]");
  });
});

describe("a line is said twice only when the picture shows words of its own", () => {
  const ad = (picture, hook) => ({ hook, idea: "", design: { format: "photo", picture, render: "photo", photo: "A cup broken in half." }, draft: {} });
  const twice = (faults) => faults.filter((f) => f.includes("already says it"));

  // Production 2026-10-10: all three of these were sent back, a whole rewrite for nothing.
  it("leaves a photo whose picture names the words it sets", () => {
    expect(twice(checkV2Concepts([ad("A close shot of a broken cup. Large type across the shot reads: '89 OF 104 GAVE IT 5 STARS.'", "89 OF 104 GAVE IT 5 STARS.")], CHOCOLATE))).toEqual([]);
  });

  it("still catches a chat that says the same line", () => {
    expect(twice(checkV2Concepts([ad("A phone chat: 'Build me a campaign for my skincare line'.", "Build me a campaign")], SOFTWARE))).toHaveLength(1);
  });
});
