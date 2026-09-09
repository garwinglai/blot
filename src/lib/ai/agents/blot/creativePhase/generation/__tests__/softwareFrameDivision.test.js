/**
 * A software ad decides how the square divides before it places anything in it.
 *
 * ⚠️ THE DIAGNOSIS, AND IT IS SPECIFIC TO SOFTWARE. A photograph of a jacket carries
 * no lettering, so a headline set over it competes with nothing. An interface is
 * already full of type — labels, buttons, column headers, its own headline — so a
 * headline on the same field is one typographic system laid over another. Dogfooded
 * 2026-09-09 against two live renders built from real product screenshots: both
 * pictures were good and both layouts were the same failure.
 *
 * ⚠️ THE MENU ALREADY HAD THE ANSWER AND IT KEPT LOSING. `colour field split` has sat
 * in OVERLAY_TREATMENTS the whole time, one structural option among sixteen mostly
 * non-structural ones, picked by a model that had already decided the shot. A rule
 * that competes inside a menu loses to a rule stated in the medium block — the same
 * lesson this pipeline has learned about registers, crops and finishes.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

const base = (industry, description) => ({
  business: { name: "Testco", industry, description, audience: "buyers" },
  product: { title: "Testco", description: "A thing" },
  angle: { label: "An angle", hook: "A hook", awareness: "solution_aware" },
  headline: "A hook",
  brand: { colors: { primary: [{ hex: "#5B3FC4" }] } },
});

const SAAS = base("B2B SaaS platform", "Project software for teams");
const APP = base("Mobile app", "A running app for iOS and Android");
const SHOP = base("Fashion & Apparel ecommerce", "Yoga clothing");
const SERVICE = base("Professional Services", "An event design studio");

describe("the division is stated for software", () => {
  it("tells a SaaS advertiser to divide the square before placing anything", () => {
    const out = buildArtDirectorPrompt(SAAS);
    expect(out).toMatch(/Decide how the square DIVIDES before you place anything in it/);
  });

  it("says why, in terms of the interface's own type", () => {
    // The reason is what makes the rule survive compression. Without it this reads as
    // an arbitrary layout preference and loses to whatever the shot wants.
    expect(buildArtDirectorPrompt(SAAS))
      .toMatch(/An interface is already full of its own type/);
  });

  it("reaches an app advertiser too", () => {
    expect(buildArtDirectorPrompt(APP)).toMatch(/Decide how the square DIVIDES/);
  });
});

describe("four answers, so a cohort does not come back as one split", () => {
  const out = buildArtDirectorPrompt(SAAS);

  it("offers the side split", () => {
    expect(out).toMatch(/a flat field of one colour holding the type down one side/);
  });

  it("offers the band", () => {
    expect(out).toMatch(/a band of flat colour holding the type along the top or the bottom/);
  });

  it("offers the inset panel", () => {
    expect(out).toMatch(/the interface inset as a panel with a wide margin/);
  });

  it("offers the undivided field, and says it is the best one to earn", () => {
    expect(out).toMatch(/one undivided field/);
    expect(out).toMatch(/The last is the hardest and the best when the shot is framed for it/);
  });
});

describe("what it does not do", () => {
  it("says nothing about dividing the square to a clothing brand", () => {
    // A photograph has no competing type, and imposing a split on every ecommerce ad
    // would cost the shots this pipeline is already good at.
    expect(buildArtDirectorPrompt(SHOP)).not.toMatch(/Decide how the square DIVIDES/);
  });

  it("says nothing to a local service either", () => {
    expect(buildArtDirectorPrompt(SERVICE)).not.toMatch(/Decide how the square DIVIDES/);
  });

  it("names colour and content rather than geometry", () => {
    // ⚠️ THIS FILE HAS DRAWN ITS OWN INSTRUCTIONS BEFORE: "fills the frame with
    // deliberate weight and margin" came back as a white border, and "Progress bar"
    // came back as the words. So each option says what is ON each side of the
    // division, and the block never asks for a rule, a border or a line.
    const out = buildArtDirectorPrompt(SAAS);
    expect(out).toMatch(/name the colour on each side/);
    const block = out.slice(out.indexOf("An interface is already full of its own type"));
    const division = block.slice(0, block.indexOf("the interface keeps its own words"));
    for (const geometry of [/\bborder\b/i, /\bdivider\b/i, /\bstroke\b/i, /\bpercent\b/i, /\b\d+%/]) {
      expect(division).not.toMatch(geometry);
    }
  });

  it("closes on where the type goes, not on where it must not", () => {
    // A named prohibition summons the thing in these prompts, so the last line states
    // the placement positively rather than forbidding an overlap.
    expect(buildArtDirectorPrompt(SAAS))
      .toMatch(/the type sits on its own colour and the interface keeps its own words/);
  });
});
