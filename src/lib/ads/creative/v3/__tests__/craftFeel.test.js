import { describe, it, expect } from "vitest";
import { conceptCraft } from "@/lib/ads/creative/v2/conceptCraft";
import { describedWriterBrief } from "../brief";
import { adHtmlBrief } from "@/lib/ads/creative/v2/render/writeAdHtml";

/**
 * Owner call 2026-11-04, after looking at every test ad: too polished reads as AI, and one large
 * line over a photo on every ad is a limit nothing asked for.
 */
describe("the writer chooses how a picture feels and how much it says", () => {
  const briefs = [conceptCraft(), conceptCraft({ copy: false, many: false, history: false }), describedWriterBrief("a runner on a city street")];
  it("asks how the picture was really taken, not how a camera is set", () => {
    for (const b of briefs) {
      expect(b).toMatch(/how each picture would really have been taken/);
      expect(b).not.toMatch(/camera, lens and light/);
    }
  });
  it("shows software through its own screen, never a dark one (owner dogfood 2026-11-18)", () => {
    for (const b of briefs) expect(b).toMatch(/Software is the exception to a photo of a moment/);
  });
  it("lets the words take the form and amount the ad needs", () => {
    expect(conceptCraft()).toMatch(/labels on the parts of the product/);
    expect(conceptCraft()).not.toMatch(/one short line of a few large words|keep the words few/);
  });
  it("the layout follows the ad's feel and sets every piece the idea gives it", () => {
    const html = adHtmlBrief({ ad: { hook: "Lighter.\nLasts all day.", design: { format: "product close-up with labels", picture: "the shoe with two labels" } }, brand: { name: "Allbirds" }, width: 1080, height: 1350, hasLogo: false, hasPhoto: true });
    expect(html).not.toMatch(/at most one small line|built it in Figma/);
    expect(html).toMatch(/each piece where and how large the brief says/);
  });
});
