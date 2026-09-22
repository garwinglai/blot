import { describe, it, expect } from "vitest";

/**
 * ⚠️ THE BUG THIS PINS. Two independent passes write on-image text onto the same
 * box: the owner approves `approved_scene` during planning, and the cohort brief
 * later writes `overlay_text`. An approved scene BECOMES the render prompt, so the
 * words drawn are the scene's — but the validity gate was handed overlayText, and
 * the two routinely disagree.
 *
 * Live 2026-08-16, one three-ad Blot campaign, both misses on the same build:
 *   required "Your brand. Remembered."  → rendered "Blot remembers your brand"
 *   required "$3,000/mo → one chat"     → rendered "Fire your Meta ads agency"
 *
 * Two rerolls on three ads (67% vs a 22% measured baseline), and NEITHER could
 * ever pass: the string the gate wanted was not in the prompt it was rendering
 * from. Rerolling an identical prompt cannot add a headline nobody asked for.
 *
 * The rule is a one-liner in generateOneCreative, so this pins the rule rather
 * than the wiring — the wiring is covered by the build tests, and the thing that
 * must not silently regress is WHICH string the gate is told to look for.
 */
const gateHeadlineFor = ({ approvedText, approvedOnImageText, headlineInImage, overlayText }) =>
  approvedOnImageText?.trim() || (approvedText ? null : (headlineInImage || overlayText || null));

describe("which headline the validity gate is asked to verify", () => {
  it("stands down when the owner approved the scene, because the prompt is the spec", () => {
    expect(gateHeadlineFor({
      approvedText: 'A flat charcoal field. "Blot remembers your brand" stacked large.',
      overlayText: "Your brand. Remembered.",
    })).toBeNull();
  });

  it("still checks the headline when the art director wrote the scene", () => {
    expect(gateHeadlineFor({ approvedText: "", overlayText: "Wash it. Reuse it." }))
      .toBe("Wash it. Reuse it.");
  });

  it("keeps the studio override winning on the art-directed path", () => {
    expect(gateHeadlineFor({
      approvedText: "",
      headlineInImage: "Explicit override",
      overlayText: "cohort brief text",
    })).toBe("Explicit override");
  });

  /**
   * ⚠️ AN APPROVED SCENE WINS EVEN OVER AN EXPLICIT OVERRIDE. If the owner agreed
   * a picture, that picture's words are what gets drawn — an override that
   * disagrees is the same guaranteed-false check by another route.
   */
  it("stands down even when an override is set, if a scene was approved", () => {
    expect(gateHeadlineFor({
      approvedText: "A blank white credit card on charcoal.",
      headlineInImage: "Something else entirely",
      overlayText: "And a third thing",
    })).toBeNull();
  });

  it("passes null through when there is no on-image text at all", () => {
    expect(gateHeadlineFor({ approvedText: "", overlayText: null })).toBeNull();
  });

  /**
   * ⚠️ AND THE CHECK COMES BACK ON WHEN THE APPROVED SCENE CARRIES ITS OWN WORDS.
   *
   * The 2026-08-16 scar above is about a string from a DIFFERENT pass. `on_image_text` is
   * the same draft the prompt was written from — draftCreatives hands the line to
   * artDirectAd as the headline, and artDirectAd puts it in the prompt — so requiring it
   * asks for exactly what the instruction already says, which is a check that can pass.
   *
   * Standing down entirely cost what it was always going to cost. Live 2026-09-22, two of
   * six ads shipped with the approved words broken in the frame: "STILL" set as "ST IL L",
   * and "Most winners die in 3-4 weeks" rendered with the "in" missing. Approved one line,
   * paid for the picture, got another — with the check that reads words switched off.
   */
  it("requires the words the owner approved when the scene carries them", () => {
    expect(gateHeadlineFor({
      approvedText: 'A studio set. "Most winners die in 3-4 weeks" across a caption bar.',
      approvedOnImageText: "Most winners die in 3-4 weeks",
    })).toBe("Most winners die in 3-4 weeks");
  });

  // An older box, or a set whose picture was always meant to be wordless, behaves exactly
  // as it did before: the scene is the whole specification and nothing is required.
  it("still stands down for an approved scene with no words of its own", () => {
    expect(gateHeadlineFor({
      approvedText: "A single shoe on a warm oak floor.",
      approvedOnImageText: null,
      overlayText: "A line from somewhere else",
    })).toBeNull();
    expect(gateHeadlineFor({ approvedText: "A quiet desk.", approvedOnImageText: "   " })).toBeNull();
  });
});
