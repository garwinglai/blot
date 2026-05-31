import { describe, it, expect } from "vitest";
import { buildEditInstruction } from "../buildEditInstruction";

describe("buildEditInstruction", () => {
  it("returns empty string for empty/blank input", () => {
    expect(buildEditInstruction("")).toBe("");
    expect(buildEditInstruction("   ")).toBe("");
    expect(buildEditInstruction(undefined)).toBe("");
  });

  it("carries the user's ask verbatim", () => {
    const out = buildEditInstruction("remove the price tag");
    expect(out).toContain("remove the price tag");
  });

  it("constrains the edit to keep the rest of the image unchanged", () => {
    const out = buildEditInstruction("make the wall blue");
    expect(out.toLowerCase()).toContain("only this change");
    expect(out.toLowerCase()).toContain("keep everything else");
  });

  it("preserves quoted in-image text exactly", () => {
    const out = buildEditInstruction('add the text "50% OFF"');
    expect(out).toContain('"50% OFF"');
  });

  it("does not inject scenes, props, or story (faithful, not inflated)", () => {
    const out = buildEditInstruction("brighten the photo").toLowerCase();
    expect(out).not.toMatch(/santa|snow|mansion|golden retriever|festive scene/);
  });
});
