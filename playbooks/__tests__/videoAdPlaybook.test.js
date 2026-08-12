/**
 * The clip that prompted this playbook: "slow camera push-in toward the pad, soft
 * studio lighting, product fills the frame gradually". It rendered cleanly and was
 * worthless — nothing happened, nothing was demonstrated, and the push-in ran past the
 * product so the last frame was abstract fabric. Every test here is anchored to that
 * shot or its fix.
 */

import { describe, it, expect } from "vitest";
import {
  REELS_SAFE_ZONE,
  CAPTION_FACTS,
  DURATION_BOUNDS_SEC,
  RENDER_PATH_FACTS,
  SHOT_FAILURES,
  PLAYBOOK_META,
  renderVideoAdBlock,
  unaddressedFailures,
} from "../videoAdPlaybook";

// The real shot from the live run.
const SLOP = "slow camera push-in toward the pad, soft studio lighting, product fills the frame gradually, calm and minimal movement";
// The same product, as an ad.
// ⚠️ No words. The picture argues: the dog uses it, it goes in the wash, it comes out
// clean. Reworded when the on-screen-text requirement was reversed — the old version
// of this fixture ended with 'Text reads "Wash it. Reuse it."', which now FAILS.
const AD = "In an ordinary living room, a dog settles onto the pad. A hand then lifts it off the floor and drops it into an open washing machine, and the door closes. Ends on the whole pad, clean and flat on the floor.";

describe("reading the slop shot back", () => {
  // ⚠️ It must NOT be flagged for lacking words. That check was REVERSED: burned-in
  // marketing text is the failure now, not its absence.
  it("does not fault it for having no words on screen", () => {
    expect(unaddressedFailures(SLOP)).not.toContain("needs_words_to_work");
  });

  it("catches the studio look, which is the commercial tell", () => {
    expect(unaddressedFailures("slow push-in on the pad, soft studio lighting")).toContain("reads_as_a_commercial");
  });

  it("catches that the motion demonstrates nothing", () => {
    expect(unaddressedFailures(SLOP)).toContain("motion_without_purpose");
  });

  it("catches the push-in with no end point, which is how the product got cropped out", () => {
    expect(unaddressedFailures(SLOP)).toContain("product_lost_in_frame");
  });
});

describe("reading the ad version back", () => {
  it("passes every checkable failure", () => {
    expect(unaddressedFailures(AD)).toEqual([]);
  });

  it("credits a push-in that states where it stops", () => {
    const shot = "Push in on the bed as a cat jumps onto it, ending on the whole product.";
    expect(unaddressedFailures(shot)).not.toContain("product_lost_in_frame");
  });

  it("credits motion that is an action rather than a camera move", () => {
    const shot = "A hand folds the pad in half and sets it on a shelf in a hallway cupboard.";
    expect(unaddressedFailures(shot)).not.toContain("motion_without_purpose");
  });

  // A camera move alongside a real action is fine — it is aimless drift that is not.
  it("allows a camera move that accompanies an action", () => {
    const shot = "The camera pans as a dog walks over and sits on the bed in a sunlit kitchen. Ends on the whole bed.";
    expect(unaddressedFailures(shot)).not.toContain("motion_without_purpose");
  });
});

describe("an empty shot has skipped every check, not passed them", () => {
  it("reports all failures for empty text", () => {
    expect(unaddressedFailures("")).toHaveLength(SHOT_FAILURES.length);
    expect(unaddressedFailures(null)).toHaveLength(SHOT_FAILURES.length);
  });
});

describe("platform facts", () => {
  // Meta's interface covers the top 14% and bottom 35% of a Reel. Text there is
  // hidden, not read — so these numbers are load-bearing.
  it("states the Reels safe zone", () => {
    expect(REELS_SAFE_ZONE.top).toBe(0.14);
    expect(REELS_SAFE_ZONE.bottom).toBe(0.35);
    expect(REELS_SAFE_ZONE.sides).toBe(0.06);
  });

  it("keeps the pixel figures consistent with the percentages at 1080x1920", () => {
    expect(REELS_SAFE_ZONE.px1080x1920.top).toBe(Math.round(1920 * REELS_SAFE_ZONE.top));
    expect(REELS_SAFE_ZONE.px1080x1920.bottom).toBe(Math.round(1920 * REELS_SAFE_ZONE.bottom));
    expect(REELS_SAFE_ZONE.px1080x1920.sides).toBe(Math.round(1080 * REELS_SAFE_ZONE.sides));
  });

  it("gives a disclaimer more bottom room than the default", () => {
    expect(REELS_SAFE_ZONE.bottomWithDisclaimer).toBeGreaterThan(REELS_SAFE_ZONE.bottom);
  });

  it("bounds duration", () => {
    expect(DURATION_BOUNDS_SEC.min).toBeLessThan(DURATION_BOUNDS_SEC.recommendedMax);
  });

  // ⚠️ The fact most likely to be missed: an animated frame keeps its own shape, so
  // a square product photo cannot become a 9:16 ad through image-to-video.
  it("records that only the reference path can compose a new scene", () => {
    expect(RENDER_PATH_FACTS.image_to_video.inheritsSourceShape).toBe(true);
    expect(RENDER_PATH_FACTS.image_to_video.canComposeNewScene).toBe(false);
    expect(RENDER_PATH_FACTS.reference_to_video.canComposeNewScene).toBe(true);
  });

  it("is sourced and dated, with the source kind stated", () => {
    expect(PLAYBOOK_META.sources.length).toBeGreaterThan(0);
    for (const s of PLAYBOOK_META.sources) {
      expect(s.url).toMatch(/^https:\/\//);
      expect(s.kind).toBeTruthy();
    }
    expect(PLAYBOOK_META.nextReviewDue > PLAYBOOK_META.lastReviewed).toBe(true);
  });
});

describe("the block Blot reads", () => {
  const block = renderVideoAdBlock({ placement: "reels" });

  it("leads with the point: decide the argument before the shot", () => {
    expect(block).toMatch(/not an ad/i);
    expect(block).toMatch(/ARGUES/);
  });

  it("carries the safe zone numbers", () => {
    expect(block).toMatch(/14%/);
    expect(block).toMatch(/35%/);
    expect(block).toMatch(/269px/);
  });

  it("says a product photo cannot be animated into a vertical ad", () => {
    expect(block).toMatch(/keeps that frame's shape/);
  });

  it("hands over every checkable failure as a question", () => {
    for (const f of SHOT_FAILURES) expect(block).toContain(f.test);
  });

  // ⚠️ Per the repo's design note: judgment belongs to the LLM. A playbook that
  // starts prescribing hooks pre-biases every ad, so this asserts the absence.
  it("does not tell Blot what to argue", () => {
    expect(block).not.toMatch(/pain point is|always lead with|use a testimonial|best angle for/i);
  });
});

/**
 * ⚠️ THE REVERSAL. This playbook first REQUIRED on-screen text; the owner called it
 * the other way on 2026-08-11 and the delivery data agrees. Tested explicitly because
 * a reversal is exactly the kind of thing a later reader "fixes" back.
 */
describe("words on the video", () => {
  it("flags a shot that leans on a burned-in headline", () => {
    const shot = 'The pad on a floor. Text reads "Tired of tossing pads?" then the product.';
    expect(unaddressedFailures(shot)).toContain("needs_words_to_work");
  });

  it("flags a title card", () => {
    const shot = 'A title card says "Machine washable", then a dog lies on the pad.';
    expect(unaddressedFailures(shot)).toContain("needs_words_to_work");
  });

  it("passes a wordless shot that argues with the picture", () => {
    expect(unaddressedFailures(AD)).not.toContain("needs_words_to_work");
  });

  it("tells the model where the words actually go", () => {
    const block = renderVideoAdBlock();
    expect(block).toMatch(/primary text and headline/);
    expect(block).toMatch(/OUTSIDE the video/);
  });

  it("asks for a real room rather than a studio", () => {
    expect(renderVideoAdBlock()).toMatch(/real post, not a commercial/);
  });

  // A branded overlay and a spoken caption pull in opposite directions, and
  // collapsing them into "text" is how the wrong one gets burned in.
  it("keeps branded overlays and spoken captions on opposite sides", () => {
    expect(CAPTION_FACTS.brandedOverlay.burn).toBe(false);
    expect(CAPTION_FACTS.spokenCaptions.burn).toBe(true);
  });

  it("records the endpoints that can burn spoken captions", () => {
    expect(CAPTION_FACTS.falEndpoints.length).toBeGreaterThan(0);
  });
});
