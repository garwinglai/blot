import { describe, it, expect } from "vitest";
import { buildRedrawOptions } from "../redrawOptions";

const ids = (words) => buildRedrawOptions(words).map((o) => o.id);

describe("buildRedrawOptions", () => {
  it("offers to keep the words, and names them, when the ad has a record", () => {
    const [keep] = buildRedrawOptions("Pads that match your home");
    expect(keep.id).toBe("keep");
    expect(keep.description).toContain("Pads that match your home");
  });

  it("drops the keep row when the words aren't known", () => {
    // Every ad built before the box stored its overlay. Offering to keep text we
    // can't name is how the user ends up told the headline carried over while
    // looking at a clean image.
    expect(ids(null)).toEqual(["new", "none", "blot"]);
  });

  it("treats blank or whitespace-only words as no record", () => {
    expect(ids("   ")).not.toContain("keep");
    expect(ids("")).not.toContain("keep");
  });

  it("always offers a wordless option and an explicit 'your call'", () => {
    for (const words of ["50% OFF", null]) {
      expect(ids(words)).toContain("none");
      expect(ids(words)).toContain("blot");
    }
  });

  it("carries the words INSIDE the keep instruction, not just as a mode", () => {
    // They may have been read off the current image rather than stored on the
    // ad, in which case there is nothing to look them up from later. A bare
    // "keep them" would come back silent again.
    const keep = buildRedrawOptions("Pads that match your home").find((o) => o.id === "keep");
    expect(keep.sendValue).toContain('"Pads that match your home"');
  });

  it("sends a full instruction, not a bare label, since it posts as the user's message", () => {
    for (const opt of buildRedrawOptions("50% OFF")) {
      expect(opt.sendValue.split(" ").length).toBeGreaterThan(4);
      expect(opt.sendValue).toMatch(/[.!]$/);
    }
  });

  it("gives every row a distinct instruction, so a pick is unambiguous", () => {
    const sent = buildRedrawOptions("50% OFF").map((o) => o.sendValue);
    expect(new Set(sent).size).toBe(sent.length);
  });

  it("renames the new-words row when there is nothing to replace", () => {
    expect(buildRedrawOptions("x").find((o) => o.id === "new").title).toBe("Write new words for it");
    expect(buildRedrawOptions(null).find((o) => o.id === "new").title).toBe("Put new words on it");
  });
});
