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
   * ⚠️ BOTH LOGOS SHIP AND CSS PICKS ONE. The theme class is set pre-paint, so
   * branching in JS would flash the wrong mark on load. The failure mode this
   * guards is the ink mark being drawn on the near-black dark ground, where it is
   * invisible — and a missing avatar looks like a layout bug, not a theme bug, so
   * it gets debugged in the wrong place.
   */
  it("ships a light and a dark mark rather than choosing in JS", () => {
    const markup = html();
    expect(markup).toContain("logo-light");
    expect(markup).toContain("logo-dark");
  });

  /**
   * ⚠️ DECORATIVE, AND IT HAS TO SAY SO. The prose beside it already names the
   * speaker, so an announced logo on every step is nine interruptions telling a
   * screen reader user something the words have already said.
   */
  it("hides the mark from screen readers", () => {
    expect(html()).toContain('aria-hidden="true"');
  });

  /**
   * ⚠️ THE GUTTER AND THE MARK ARE ONE MEASUREMENT IN TWO FILES, which is exactly
   * how a column drifts. Anything that is NOT Blot speaking (the section
   * headings) has to line up with the text using TUTORIAL_GUTTER, so growing the
   * mark without growing the gutter leaves those headings hanging off the left of
   * every paragraph. Nothing about that throws.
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

  /**
   * ⚠️ EVERY BLOCK BLOT SPEAKS IN, OR THE UNMARKED ONE READS AS SOMEBODY ELSE.
   * There are only two, and the outro is the one most likely to be forgotten: it
   * is written months apart from the steps and sits below the seam where the real
   * conversation begins, which is precisely where an unattributed paragraph is
   * most confusing.
   */
  it("marks the step blocks and the outro", () => {
    for (const file of ["TutorialStepBlock.jsx", "TutorialOutro.jsx"]) {
      expect(read(file), file).toMatch(/<TutorialSpeaker>/);
    }
  });

  /**
   * ⚠️ THE HEADINGS SHARE THE COLUMN WITHOUT TAKING A MARK. They are chapter
   * dividers, not Blot talking, so a mark would claim the words are spoken. They
   * still have to sit on the text's left edge.
   */
  it("indents the section headings without marking them", () => {
    const src = read("TutorialSectionHeader.jsx");
    expect(src).toContain("TUTORIAL_GUTTER");
    expect(src).not.toContain("TutorialSpeaker>");
  });
});
