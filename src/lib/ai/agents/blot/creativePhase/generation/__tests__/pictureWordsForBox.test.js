import { describe, it, expect } from "vitest";
import { pictureWordsForBox } from "../buildCohortCreatives";

/**
 * ⚠️ THE APPROVED SHOT CAN GO STALE. Live 2026-08-19 the owner typed: I want the
 * headline to be "Your Meta ads that run themselves". Blot answered "Ad 1 is updated
 * with that headline" and called no tool. The ad rendered "Your Meta ads. On
 * autopilot." — the line from before they asked. The copy got the change (every body
 * opens with the new hook) and the picture did not, because the two are decided at
 * different moments and only the copy's was re-decided.
 */
const HOOK = "Your Meta ads that run themselves";
const STALE = "Your Meta ads. On autopilot.";

const box = (scene, hook = HOOK) => ({ ad_index: 0, angle: { hook }, approved_scene: scene });

describe("pictureWordsForBox", () => {
  it("replaces a shot's words when the owner has changed the headline since", () => {
    expect(pictureWordsForBox(box({ on_image_text: STALE }), null)).toBe(HOOK);
  });

  it("leaves the shot alone when it already carries the agreed line", () => {
    const said = "Your Meta ads that run themselves. Built in one chat.";
    expect(pictureWordsForBox(box({ on_image_text: said }), null)).toBe(said);
  });

  it("ignores punctuation and case when asking whether the line survived", () => {
    const said = "YOUR META ADS, THAT RUN THEMSELVES!";
    expect(pictureWordsForBox(box({ on_image_text: said }), null)).toBe(said);
  });

  /**
   * ⚠️ THE OWNER'S OWN WORDS OUTRANK A HOOK, whenever they were written. Overriding
   * them would be the same defect wearing the other coat.
   */
  it("never overwrites a line the owner typed themselves", () => {
    const theirs = "Stop babysitting your ad account";
    const scene = { on_image_text: theirs, words_are_the_owners: true };
    expect(pictureWordsForBox(box(scene), null)).toBe(theirs);
  });

  /**
   * ⚠️ A BARE FRAME IS A CHOSEN OUTCOME. Printing a headline onto a picture meant to
   * carry none would be the opposite of the bug this fixes.
   */
  it("does not put words on a picture that had none", () => {
    expect(pictureWordsForBox(box({ on_image_text: null }), null)).toBeNull();
    expect(pictureWordsForBox(box(null), null)).toBeNull();
  });

  it("still prefers the approved shot over the cohort brief", () => {
    const brief = { 0: { overlay_text: "a line nobody read" } };
    expect(pictureWordsForBox(box({ on_image_text: STALE }, null), brief)).toBe(STALE);
  });

  it("falls back to the cohort brief when no shot carries words", () => {
    const brief = { 0: { overlay_text: "the brief's line" } };
    expect(pictureWordsForBox(box(null, null), brief)).toBe("the brief's line");
  });

  it("leaves everything alone when the angle has no hook", () => {
    expect(pictureWordsForBox(box({ on_image_text: STALE }, null), null)).toBe(STALE);
  });
});
