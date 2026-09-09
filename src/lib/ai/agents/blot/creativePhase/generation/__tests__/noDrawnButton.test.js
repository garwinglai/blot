/**
 * The picture never draws a button.
 *
 * ⚠️ THIS IS A COMPLIANCE FLOOR, NOT A TASTE PREFERENCE. Meta's Nonexistent
 * Functionality policy prohibits an ad image that depicts an interactive element
 * which does not work — a play button that plays nothing, an X that closes
 * nothing, and a rounded pill reading "Start Free" that a finger lands on for
 * nothing. Until 2026-09-09 this brief took a `cta` string and instructed the
 * model to "draw it as a solid rounded pill with the label inside, sized and
 * placed the way a finished ad would", and two awareness stages asked for one by
 * name. Every product-aware and most-aware ad shipped with a dead button on it.
 *
 * ⚠️ AND THE REAL BUTTON WAS ALWAYS THERE. Meta renders the ad's actual
 * call-to-action beneath the picture from `call_to_action_type`, which lives on a
 * different object and is untouched by any of this. The drawn pill was a second,
 * fake copy of an ask the platform was already making.
 *
 * What replaced it fills the same space with a fact: the trial length, the card
 * that is not required, what comes off the price.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

const BASE = {
  business: { name: "Blot", industry: "B2B SaaS platform", audience: "owner-operators" },
  product: { title: "Blot", description: "An AI media buyer for Meta ads" },
  angle: { label: "Ads that run themselves", hook: "Meta ads that run themselves", awareness: "most_aware" },
  headline: "Meta ads that run themselves",
  brand: { colors: { primary: [{ hex: "#795DA5" }] } },
};

const build = (over = {}) => buildArtDirectorPrompt({ ...BASE, ...over });

describe("the brief never asks for a drawn button", () => {
  it("does not instruct a rounded pill, at any awareness stage", () => {
    for (const awareness of ["unaware", "problem_aware", "solution_aware", "product_aware", "most_aware"]) {
      const out = build({ angle: { ...BASE.angle, awareness }, reassurance: "7-day free trial" });
      expect(out).not.toMatch(/solid rounded pill/i);
      expect(out).not.toMatch(/call-to-action button/i);
    }
  });

  it("labels the words low in the frame by their job, not by a container", () => {
    // ⚠️ THE NAME IS THE FIX. A budget line reading `button: "..."` gets a button
    // drawn however carefully the prose around it is worded — the same failure this
    // pipeline hit with "Progress bar" and every other named container.
    const out = build({ reassurance: "No credit card required" });
    expect(out).toContain('reassurance: "No credit card required"');
    expect(out).not.toContain('button: "No credit card required"');
  });

  it("says why the frame does not have to ask a second time", () => {
    // Positive phrasing carries the whole rule: the platform draws the real ask, so
    // the picture's job is to make saying yes feel safe. Naming the prohibited pill
    // here would summon it.
    const out = build({ reassurance: "Cancel anytime" });
    expect(out).toMatch(/Meta draws this ad's actual call-to-action beneath the picture/i);
  });

  it("sets the reassurance as the quietest thing in the frame", () => {
    const out = build({ reassurance: "Free returns", callouts: ["MACHINE WASHABLE"] });
    expect(out).toMatch(/The reassurance is the quietest thing in the frame/i);
  });

  it("carries no reassurance instruction when there is no fact to state", () => {
    // There is no honest default. Inventing a trial the business does not run is a
    // worse outcome than an ad that ends on the advertiser's mark.
    const out = build({});
    expect(out).not.toMatch(/The reassurance is the last thing a reader needs/i);
  });
});

describe("a control inside a depicted interface is still allowed", () => {
  it("keeps a screenshot's own chrome on the brand palette", () => {
    // A software ad shows a real product screen, and the buttons in it are part of
    // the product. Stripping them from the brand lock would let the interface drift
    // off-brand, which is the drift that block was written to stop.
    const out = build({ brand: { colors: { primary: [{ hex: "#795DA5" }], neutral: [{ hex: "#FAFAFA" }] } } });
    expect(out).toContain("the controls inside an interface the ad depicts");
  });
});
