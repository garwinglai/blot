import { describe, it, expect } from "vitest";
import { buildCompositionInstruction } from "../buildCompositionInstruction";

describe("buildCompositionInstruction", () => {
  it("names the two images by position so the model can tell them apart", () => {
    const out = buildCompositionInstruction({}).toLowerCase();
    expect(out).toContain("first image is the subject");
    expect(out).toContain("second image is the background");
  });

  it("locks the subject's identity (keep it exactly as shown)", () => {
    const out = buildCompositionInstruction({}).toLowerCase();
    expect(out).toContain("keep the subject's design exactly as shown");
    expect(out).toMatch(/shape, colors|do not redesign/);
  });

  it("preserves the provided background instead of reinventing it", () => {
    const out = buildCompositionInstruction({}).toLowerCase();
    expect(out).toContain("use the second image as the actual background");
    expect(out).toMatch(/do not redraw or replace/);
  });

  it("instructs structural integration (scale, perspective, lighting, shadows)", () => {
    const out = buildCompositionInstruction({}).toLowerCase();
    expect(out).toContain("fits structurally");
    expect(out).toMatch(/scale and perspective/);
    expect(out).toMatch(/lighting/);
    expect(out).toMatch(/shadow/);
  });

  it("returns a full instruction even with no prompt (scene comes from the image)", () => {
    const out = buildCompositionInstruction({});
    expect(out.length).toBeGreaterThan(0);
    expect(out).not.toContain("Placement:");
  });

  it("carries the user's placement direction verbatim and forbids invented props", () => {
    const out = buildCompositionInstruction({ prompt: "on the table, centered" });
    expect(out).toContain("on the table, centered");
    expect(out.toLowerCase()).toContain("do not add unrelated subjects or props");
  });

  it("bakes a quoted headline verbatim when given", () => {
    const out = buildCompositionInstruction({ headline: "50% OFF" });
    expect(out).toContain('"50% OFF"');
  });

  it("omits the headline line cleanly when none is given", () => {
    const out = buildCompositionInstruction({ prompt: "by the window" });
    expect(out).not.toContain("Add the text");
  });

  it("tolerates being called with no args", () => {
    expect(() => buildCompositionInstruction()).not.toThrow();
    expect(buildCompositionInstruction().length).toBeGreaterThan(0);
  });
});
