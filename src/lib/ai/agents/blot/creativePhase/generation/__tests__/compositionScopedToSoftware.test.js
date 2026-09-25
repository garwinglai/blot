/**
 * How the frame divides, and who it is allowed to speak to.
 *
 * ⚠️ MEASURED AGAINST A COMPETITOR'S ADS FOR THIS SAME PRODUCT, 2026-09-23. Four of theirs
 * held one cream ground, two sizes of type, and a headline split by COLOUR with both halves
 * at display size. Rendering our own four business types the same day: the ecommerce and
 * service ads were genuinely strong — a real photograph carrying the frame, type in one
 * clean block — and the two software ads were not. One came back with the brand name and
 * "The old way" each lettered TWICE in the same frame, a headline plate overlapping the
 * column headers beneath it, an invoice carrying a meaningless progress bar, and four tiers
 * of type.
 *
 * ⚠️ SO THE RULE IS SCOPED, AND THE SCOPE IS THE POINT. Owner call 2026-09-23: product and
 * service businesses generate well today and the change must only add. A photograph IS the
 * composition for those, and a layout rule would argue with it.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";
import { COMPOSITION_BY_TYPE, compositionFor, CRAFT_BY_TYPE } from "../businessTypeRegisters";

const base = {
  angle: { label: "Know what your ads earned", hook: "You spent the budget" },
  headline: "Know what your ads earned",
};
const briefFor = (industry, hasProductPhoto = false) =>
  buildArtDirectorPrompt({ ...base, business: { industry }, hasProductPhoto });

describe("the composition line reaches software and nothing else", () => {
  it("is written for the two types that compose from nothing", () => {
    expect(compositionFor("saas")).toContain("a third of the picture stays bare");
    expect(compositionFor("app")).toContain("a third of the picture stays bare");
  });

  /**
   * ⚠️ A DIFFERENT RULE, NOT THE SAME ONE. Handing a full-bleed photograph "one flat ground,
   * a third of the frame bare" would wreck it — that sentence is written for a frame with
   * nothing real in it. The photo-led types get the treatment AROUND the photograph, which
   * is where their faults were: a payoff line shrunk to half the setup, a mark at 2% of the
   * frame width, a gratuitous tilt, type on a grey wash.
   */
  it("gives the photo-led types their own rule", () => {
    for (const type of ["ecommerce", "local_service"]) {
      expect(compositionFor(type), type).toContain("photograph fills the frame");
      expect(compositionFor(type), type).toContain("read at thumbnail size");
      // The software sentence must never reach a photograph.
      expect(compositionFor(type), type).not.toContain("a third of the picture stays bare");
    }
  });

  it("keeps the two rules genuinely different", () => {
    expect(compositionFor("ecommerce")).not.toBe(compositionFor("saas"));
    expect(compositionFor("saas")).not.toContain("photograph fills the frame");
  });

  it("still renders nothing for a type it has no opinion about", () => {
    expect(compositionFor("anything_unknown")).toBe("");
    expect(COMPOSITION_BY_TYPE.anything_unknown).toBeUndefined();
  });

  it("puts the layout rule in a software brief", () => {
    const brief = briefFor("B2B SaaS analytics platform");
    expect(brief).toContain("a third of the picture stays bare");
    expect(brief).toContain("BRAND COLOUR marks the turn");
    expect(brief).toContain("Each piece of text appears once");
  });

  it("puts the photo-led rule in a product brief and a service brief", () => {
    for (const industry of ["Fashion & Apparel ecommerce", "Plumbing and HVAC services"]) {
      const brief = briefFor(industry, true);
      expect(brief, industry).toContain("photograph fills the frame");
      expect(brief, industry).toContain("read at thumbnail size");
      // ⚠️ AND NOT THE SOFTWARE ONE. A bare third of the frame is the opposite of what a
      // full-bleed photograph wants, and the software brief stays byte-identical.
      expect(brief, industry).not.toContain("a third of the picture stays bare");
    }
  });

  /**
   * The device both rules share, because it is the one that fixed the same fault in both:
   * the payoff landing quieter than the setup because it shrank.
   */
  it("marks the turn with colour rather than size, in every rule", () => {
    for (const [type, text] of Object.entries(COMPOSITION_BY_TYPE)) {
      expect(text, type).toMatch(/COLOUR marks the turn/);
    }
  });

  /**
   * ⚠️ THE PHOTO-LED RULE NAMES NO SPECIFIC COLOUR, and that is the fix. Its first version
   * said "the BRAND COLOUR marks the turn" and both renders ignored it — correctly, because
   * the type block IS the brand colour there, so a turn marked in it would be invisible.
   */
  it("lets the photo-led turn take whatever colour reads against the block", () => {
    expect(compositionFor("ecommerce")).toContain("against the block the type sits on");
    expect(compositionFor("ecommerce")).not.toContain("BRAND COLOUR");
  });

  /**
   * The craft floor is constant scaffolding in every brief, which is why it carries a word
   * cap. Composition is a separate idea and gets its own — a layout rule long enough to
   * compete with the scene is a layout rule that loses to it.
   */
  it("stays short enough not to crowd the scene", () => {
    for (const [type, text] of Object.entries(COMPOSITION_BY_TYPE)) {
      expect(text.trim().split(/\s+/).length, type).toBeLessThan(120);
    }
    for (const [type, text] of Object.entries(CRAFT_BY_TYPE)) {
      expect(text.trim().split(/\s+/).length, type).toBeLessThan(60);
    }
  });

  /**
   * ⚠️ POSITIVE, AND IT NAMES NO FAILURE. A prohibition printed near a render request gets
   * drawn — this repo has the scar where "No figures, no percentages" was lettered into a
   * frame. The duplicated-text defect this rule exists to fix is stated as what a finished
   * frame looks like, never as the mistake.
   */
  it("says what a finished frame looks like rather than what went wrong", () => {
    for (const text of Object.values(COMPOSITION_BY_TYPE)) {
      expect(text).not.toMatch(/\b(never|do not|don't|avoid|no more than)\b/i);
      expect(text).not.toMatch(/twice|duplicate/i);
    }
  });
});
