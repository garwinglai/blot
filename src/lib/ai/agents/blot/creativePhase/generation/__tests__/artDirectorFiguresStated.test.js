/**
 * The numbers an ad is allowed to show are named BEFORE the shot is written.
 *
 * ⚠️ THE BRIEF USED TO COMMISSION THE FABRICATION IT WAS LATER STRIPPED FOR. It asked for
 * "the campaign's own name, the figure a bar has reached" from an art director working for
 * an advertiser who has never run the campaign — so there was no real name and no real
 * figure, and it invented one every time.
 *
 * Measured on the 2026-09-23 dogfood: ad 0 was drafted three times and invented a spend
 * figure on all three ($3,840, then $4,840, then "a total spend figure"), each one paying a
 * full re-direct call before being stripped. A second ad rendered a report card reading
 * "Summer Promo — Broad", a grade of "D" and "No clear winner after 18 days of spend" —
 * none of which any gate can see, because a letter grade and a day count are not money,
 * percentages or multiples.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";
import { figuresIn } from "@/lib/ads/creative/figures";

const base = {
  angle: { label: "Know what your ads earned", hook: "You spent the budget" },
  headline: "Know which Meta ads make you money",
  business: { industry: "B2B SaaS", description: "An AI agent that runs Meta ad campaigns" },
};

const brief = (over = {}) => buildArtDirectorPrompt({ ...base, ...over });

describe("the figures the frame may carry", () => {
  it("names them, word for word, when the advertiser has some", () => {
    const out = brief({ availableFigures: ["$59", "7 days"] });
    expect(out).toContain("The only numbers anywhere in the frame are this advertiser's own");
    expect(out).toContain("$59");
    expect(out).toContain("7 days");
  });

  /**
   * ⚠️ POSITIVE, AND IT NEVER NAMES WHAT WENT WRONG. A prohibition summons the thing it
   * forbids — this repo has the scar where "No figures, no percentages" was rendered INTO a
   * frame. So the no-figures branch says what the interface DOES carry.
   */
  it("says what the interface carries instead when there are none", () => {
    const out = brief({ availableFigures: [] });
    expect(out).toContain("no figures to show");
    expect(out).toMatch(/a status\s+in plain language/);
    expect(out).toContain("bars carry the meaning by their height");
  });

  it("never prints a prohibition a render could letter into the frame", () => {
    const out = brief({ availableFigures: [] });
    expect(out).not.toMatch(/no figures, no percentages/i);
    expect(out).not.toMatch(/do not invent a (?:figure|number)/i);
  });

  /**
   * ⚠️ THE OLD SENTENCE IS GONE, NOT SOFTENED. It is the instruction that produced three
   * invented spend figures in one set, so a brief that still asks for a campaign name and a
   * bar's figure has not been fixed.
   */
  it("no longer asks for a campaign name or a bar's figure", () => {
    const out = brief({ availableFigures: ["$59"] });
    expect(out).not.toContain("the campaign's own name");
    expect(out).not.toContain("the figure a bar has reached");
  });

  /**
   * The half no gate sees: a grade, a verdict, a campaign title and a feature the product
   * does not have are all invisible to `figuresIn`, so the brief has to carry that rule.
   */
  it("holds a depicted screen to what the product really does", () => {
    const out = brief({ availableFigures: [] });
    expect(out).toContain("doing something it really does");
    expect(out).toContain("not a result this advertiser is claiming to have produced");
  });

  it("carries no figure of its own into a brief that had none", () => {
    const out = brief({ availableFigures: [] });
    const invented = figuresIn(out).filter((f) => !["1.91", "4.5"].includes(f));
    // Whatever the rest of the brief mentions (ratios, frame maths) must not be a MONEY
    // figure the art director could mistake for one of this advertiser's own.
    expect(invented.filter((f) => /^[$€£¥₹₽₺]/.test(f))).toEqual([]);
  });
});
