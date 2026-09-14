import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "fs";
import { join } from "path";
import TutorialSpeaker, { TUTORIAL_GUTTER } from "../TutorialSpeaker";

const read = (name) =>
  readFileSync(join(process.cwd(), "src/components/features/tutorial", name), "utf8");

const html = () =>
  renderToStaticMarkup(createElement(TutorialSpeaker, null, createElement("p", null, "x")));

/**
 * Blot's mark on each step of the walkthrough, so the sections are tellable
 * apart. See TutorialSpeaker.
 */
describe("the mark on Blot's tutorial blocks", () => {
  /**
   * Both logos ship and CSS picks one: the theme class is set pre-paint, so
   * branching in JS would flash the wrong mark on load.
   */
  it("ships a light and a dark mark rather than choosing in JS", () => {
    const markup = html();
    expect(markup).toContain("logo-light");
    expect(markup).toContain("logo-dark");
  });

  /** Decorative: the prose beside it already names the speaker. */
  it("hides the mark from screen readers", () => {
    expect(html()).toContain('aria-hidden="true"');
  });

  /**
   * The gutter and the mark are one measurement in two files: anything that
   * is not Blot speaking lines up with the text using TUTORIAL_GUTTER, so
   * growing the mark without growing the gutter leaves those headings
   * hanging off the left of every paragraph.
   */
  it("keeps the gutter equal to the mark plus its gap", () => {
    const src = read("TutorialSpeaker.jsx");
    const size = Number(src.match(/<BlotMark size=\{(\d+)\}/)?.[1]);
    // `gap-2` on the row. Tailwind's 2 is 8px.
    const gap = Number(src.match(/className="flex gap-(\d+)"/)?.[1]) * 4;
    const gutter = Number(TUTORIAL_GUTTER.match(/pl-\[(\d+)px\]/)?.[1]);
    expect(size, "mark size not found").toBeGreaterThan(0);
    expect(gutter).toBe(size + gap);
  });

  /** Every block Blot speaks in, or the unmarked one reads as somebody else. */
  it("marks the step blocks and the outro", () => {
    for (const file of ["TutorialStepBlock.jsx", "TutorialOutro.jsx"]) {
      expect(read(file), file).toMatch(/<TutorialSpeaker>/);
    }
  });

  /**
   * The headings share the column without taking a mark: they are chapter
   * dividers, not Blot talking, but still sit on the text's left edge.
   */
  it("indents the section headings without marking them", () => {
    const src = read("TutorialSectionHeader.jsx");
    expect(src).toContain("TUTORIAL_GUTTER");
    expect(src).not.toContain("TutorialSpeaker>");
  });
});
