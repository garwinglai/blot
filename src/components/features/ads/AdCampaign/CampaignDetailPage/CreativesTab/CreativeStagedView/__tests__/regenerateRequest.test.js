import { describe, it, expect } from "vitest";
import { WHOLE_KEY, IMAGE_KEY, toggleSelection, regenerateMessage } from "../regenerateRequest";

// The Regenerate-ad picker (owner call 2026-10-02): parts keep the angle, "Entire ad" reopens it.
describe("the regenerate picker", () => {
  it("ticks every part with the entire ad, and unticks the entire ad when a part comes off", () => {
    const all = toggleSelection(new Set(), WHOLE_KEY);
    expect([...all].sort()).toEqual([WHOLE_KEY, IMAGE_KEY, "description", "headline", "primary_text"].sort());
    const less = toggleSelection(all, "headline");
    expect(less.has(WHOLE_KEY)).toBe(false);
    expect(less.has(IMAGE_KEY)).toBe(true);
    expect(toggleSelection(all, WHOLE_KEY).size).toBe(0);
  });

  it("asks for parts on the same angle, and for the entire ad with the angle question first", () => {
    expect(regenerateMessage(new Set([IMAGE_KEY, "headline"]))).toBe("Regenerate the ad image and the headline for this ad, keeping the same angle. Ask me what I'd like changed first. Show me the new version for approval before changing anything.");
    expect(regenerateMessage(new Set(["headline"]))).toBe("Regenerate the headline for this ad, keeping the same angle. Show me the new version for approval before changing anything.");
    expect(regenerateMessage(toggleSelection(new Set(), WHOLE_KEY))).toMatch(/^Regenerate the entire ad, including what it argues\. Ask me what I want for it first\./);
    expect(regenerateMessage(new Set())).toBeNull();
  });
});
