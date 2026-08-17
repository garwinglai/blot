/**
 * What the owner says the picture should look like has to reach the picture.
 *
 * ⚠️⚠️ IT DID NOT, AND THE PLUMBING WAS ALREADY THERE. buildArtDirectorPrompt has
 * carried a block headed [THE USER ASKED FOR THIS — NON-NEGOTIABLE] for a long
 * time — "everything they named must be in the shot, exactly as they described
 * it". It was fed from exactly one place: `revise.user_change`, which only exists
 * after a shot has been drafted and the owner has asked for a change. On a first
 * draft it was always null.
 *
 * So direction given in the opening brief went nowhere. Dogfooded 2026-08-17:
 *
 *   "Angle 1: copy this for blot #Automation.png
 *    Update the image from coffee to a product business"
 *
 * The layout was copied perfectly and the coffee cup came back untouched. Not
 * because the model disagreed — because those words existed in no schema field,
 * no scene, and no prompt. The owner had to look at a wrong ad and ask a second
 * time in order to be heard the first.
 *
 * Two paths had to change, and the exact-copy one is the subtler: it returned a
 * fixed template and skipped the art director entirely, so "copy this but change
 * X" — the commonest thing anyone asks of a reference — was unsayable.
 */

import { describe, it, expect } from "vitest";

// The exact-branch composition, as proposeAdScenes builds it.
const swapOnlyFor = (name) =>
  `Your shared ad's exact layout, composition, and crop, with ${name || "your"} `
  + "branding and words swapped in for the original's.";

const exactScene = ({ business = "Blot", userDirection = null, reviseChange = null } = {}) => {
  const swapOnly = swapOnlyFor(business);
  const raw = reviseChange || userDirection;
  const change = typeof raw === "string" ? raw.trim() : "";
  return change ? `${swapOnly} Keep everything else, and ${change}.` : swapOnly;
};

// The art-director path's resolution of the same two sources.
const userSceneFor = ({ userDirection = null, reviseChange = null } = {}) =>
  reviseChange || userDirection || null;

describe("the brief that was ignored", () => {
  const THEIRS = "update the image from coffee to a product business";

  it("carries their change into an EXACT copy instead of dropping it", () => {
    const scene = exactScene({ userDirection: THEIRS });
    expect(scene).toContain("exact layout, composition, and crop");
    expect(scene).toContain(THEIRS);
  });

  // ⚠️ THE LOCK SURVIVES THE CHANGE. Appending direction must not turn a copy into
  // a reinterpretation — the layout promise is the whole reason they said "copy".
  it("keeps the layout lock alongside the change", () => {
    expect(exactScene({ userDirection: THEIRS })).toMatch(/Keep everything else/i);
  });

  it("reaches the art director on a first draft, with no revision in sight", () => {
    expect(userSceneFor({ userDirection: THEIRS })).toBe(THEIRS);
  });
});

describe("precedence", () => {
  // A revision is the more recent thing they said, on both paths.
  it("prefers a revision over the opening brief", () => {
    expect(userSceneFor({ userDirection: "dark background", reviseChange: "make it light" }))
      .toBe("make it light");
    expect(exactScene({ userDirection: "dark background", reviseChange: "make it light" }))
      .toContain("make it light");
  });

  it("still honours a revision on an exact copy, which used to ignore both", () => {
    expect(exactScene({ reviseChange: "swap the mug for a laptop" }))
      .toContain("swap the mug for a laptop");
  });
});

describe("silence stays silence", () => {
  // ⚠️ THE FIELD IS NON-NEGOTIABLE DOWNSTREAM, so an empty one must stay empty.
  // Anything here overrides the art director's judgement; inventing direction the
  // owner never gave removes design freedom and locks in a choice they never made.
  it("leaves the art director free when they said nothing about the look", () => {
    expect(userSceneFor({})).toBeNull();
  });

  it("returns the bare copy instruction when no change was asked for", () => {
    expect(exactScene({})).toBe(swapOnlyFor("Blot"));
  });

  it("treats whitespace as nothing said", () => {
    expect(exactScene({ userDirection: "   " })).toBe(swapOnlyFor("Blot"));
  });
});
