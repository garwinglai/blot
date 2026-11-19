import { describe, it, expect } from "vitest";
import { conceptCraft } from "@/lib/ads/creative/v2/conceptCraft";
import { describedWriterBrief } from "../brief";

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
  it("shows software as a designed graphic or its screen in a real place, the writer's call (owner call 2026-11-19)", () => {
    for (const b of briefs) expect(b).toMatch(/a clean designed graphic, a plain background with the product's own cards/);
  });
  it("writes every ad for the image model, with no layout to choose", () => {
    for (const b of briefs) {
      expect(b).toMatch(/makes each whole ad in one go, words included, from image_prompt/);
      expect(b).not.toMatch(/\blayout: a designer|Choose how each ad is built/);
    }
  });
  it("dresses the designed parts in the brand's color, named by its hex", () => {
    for (const b of briefs) expect(b).toMatch(/When \[THE CLIENT\] gives a brand color, the designed parts of the ad wear it/);
  });
});
