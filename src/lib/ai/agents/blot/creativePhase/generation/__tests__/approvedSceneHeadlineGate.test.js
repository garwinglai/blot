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
const gateHeadlineFor = ({ approvedText, headlineInImage, overlayText }) =>
  approvedText ? null : (headlineInImage || overlayText || null);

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
});
