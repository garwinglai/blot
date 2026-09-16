import { describe, it, expect } from "vitest";
import { revealStop } from "../revealBlocks";

const BLOCK = '```blot-stats\n{"items":[]}\n```';
const text = `Intro line.\n\n${BLOCK}\n\nAfter.`;
const start = text.indexOf("```blot-");
const end = start + BLOCK.length;

describe("revealStop", () => {
  it("steps over a finished block in one move", () => {
    expect(revealStop(text, start + 3)).toBe(end);
    expect(revealStop(text, end - 1)).toBe(end);
  });

  it("leaves text around blocks to type as usual", () => {
    expect(revealStop(text, 5)).toBe(5);
    expect(revealStop(text, end + 2)).toBe(end + 2);
    expect(revealStop("No blocks here.", 7.5)).toBe(7.5);
  });

  it("waits in front of a block whose closing fence hasn't arrived", () => {
    const partial = `Intro.\n\n\`\`\`blot-ads\n{"angles":[`;
    expect(revealStop(partial, partial.length)).toBe(partial.indexOf("```blot-"));
  });
});
