/**
 * This sentence is read by a person AND by Blot, which is what makes it worth
 * pinning. Two ways it can go wrong and neither shows up as an error:
 *
 *  1. THE WRONG AD. Draft indexes are 0-based, every surface a person sees is
 *     1-based. Off by one and Blot confidently redraws a different ad.
 *  2. A DIRECTION THAT ISN'T ONE. The button SENDS this, so the user never sees
 *     it before Blot does. If it implies they already said what they wanted
 *     changed, Blot skips the question and re-rolls blind, which is the exact
 *     behaviour this button was changed to get away from.
 */

import { describe, it, expect } from "vitest";
import { buildRedrawPrompt, buildRedrawLabel } from "../redrawPrompt";

const image = { kind: "media", label: "Ad image" };
const video = { kind: "media", label: "Ad video" };
const carousel = { kind: "media", label: "Carousel images" };

describe("naming the ad", () => {
  it("counts from 1, the way the user sees it", () => {
    expect(buildRedrawPrompt(image, 0)).toContain("for ad 1");
    expect(buildRedrawPrompt(image, 3)).toContain("for ad 4");
  });

  it("names no ad rather than the wrong one when the index is missing", () => {
    // "for ad NaN" or a silent "for ad 1" both send Blot at something specific.
    // Saying nothing lets it ask.
    const out = buildRedrawPrompt(image, null);
    expect(out).not.toContain("ad NaN");
    expect(out).not.toMatch(/for ad \d/);
    expect(out).toContain("Redraw the ad image");
  });
});

describe("naming the thing being redrawn", () => {
  it("uses the label the media change carries", () => {
    expect(buildRedrawPrompt(video, 0)).toContain("Redraw the ad video");
    expect(buildRedrawPrompt(carousel, 1)).toContain("Redraw the carousel images");
  });

  it("falls back to the ad image rather than saying 'undefined'", () => {
    expect(buildRedrawPrompt({ kind: "media" }, 0)).toContain("Redraw the ad image");
  });
});

describe("what it must NOT say", () => {
  it("gives no direction, so Blot still asks what should change", () => {
    const out = buildRedrawPrompt(image, 0).toLowerCase();
    for (const word of ["instead", "different", "better", "brighter", "change it to"]) {
      expect(out).not.toContain(word);
    }
  });

  it("asks for approval, so the redraw can't write straight to the ad", () => {
    expect(buildRedrawPrompt(image, 0)).toContain("approval before changing anything");
  });

  it("carries no em dash or semicolon, like the rest of the UI copy", () => {
    const out = buildRedrawPrompt(carousel, 2);
    expect(out).not.toContain("—");
    expect(out).not.toContain(";");
  });
});

describe("what the user's own bubble reads", () => {
  // The button fires the message, so the user never typed it. Seeing themselves
  // say "show me the new version for approval before changing anything" reads
  // like the app put words in their mouth.
  it("drops the clause addressed to Blot", () => {
    expect(buildRedrawLabel(image, 2)).toBe("Redraw the ad image for ad 3.");
    expect(buildRedrawLabel(image, 2)).not.toContain("approval");
  });

  it("still says the same thing the sent message says", () => {
    // If these drift, the bubble describes a different action than the one that
    // ran, which is worse than showing the long sentence.
    for (const change of [image, video, carousel]) {
      expect(buildRedrawPrompt(change, 1).startsWith(buildRedrawLabel(change, 1))).toBe(true);
    }
  });

  it("names the same ad the sent message names", () => {
    expect(buildRedrawLabel(image, 7)).toContain("ad 8");
    expect(buildRedrawPrompt(image, 7)).toContain("ad 8");
  });

  it("names no ad when the index is missing, like the sent message", () => {
    expect(buildRedrawLabel(image, null)).toBe("Redraw the ad image.");
  });
});
