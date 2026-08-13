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
  countBeats,
  beatBudget,
  BEATS_PER_5_SEC,
  APPROVED_FRAME_MOTION,
  CLIP_MODES,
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
/**
 * ⚠️ THIS FIXTURE USED TO END "Ends on the whole pad, clean and flat on the floor" — after
 * the pad had gone into the washing machine. The `implied_cut` check flagged this file's own
 * model answer, and it was RIGHT to: a wash is a time jump, and the model renders it by
 * morphing the pad out of the drum and back onto the floor. That is the artifact the owner
 * called AI slop, sitting in the test suite as the example to imitate.
 *
 * It now ends on the ACTION. The viewer completes the wash themselves, which they do for free.
 */
const AD = "In an ordinary living room, a dog settles onto the pad. A hand then lifts it off the floor and drops it into an open washing machine, and the door closes. Ends on the whole pad in the drum.";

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
  // ⚠️ At TEN seconds, because this fixture is genuinely a two-beat shot (the dog
  // settles, THEN the pad goes in the wash) — and the beat check flagged it at 5s,
  // correctly. That is the same shape as the shot that smeared live.
  it("passes every checkable failure, given the seconds its beats need", () => {
    expect(unaddressedFailures(AD, { durationSec: 10 })).toEqual([]);
  });

  it("is flagged at 5s, because two beats do not fit", () => {
    expect(unaddressedFailures(AD, { durationSec: 5 })).toEqual(["too_many_beats"]);
  });

  // The single-beat version, which is what a 5s clip should be.
  it("passes a one-beat shot at 5s", () => {
    const one = "In an ordinary living room a dog walks over and settles onto the pad, ending with the whole pad in frame.";
    expect(unaddressedFailures(one, { durationSec: 5 })).toEqual([]);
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

  // ⚠️ A TITLE CARD AND A CREATOR-STYLE CAPTION ARE NOT THE SAME THING, and collapsing
  // them into "text" is how this file ended up forbidding exactly what the campaign path
  // does on every clip. The line is the TREATMENT, not the presence of words.
  it("separates a title card from a native overlay from a spoken caption", () => {
    expect(CAPTION_FACTS.titleCard.burn).toBe(false);
    expect(CAPTION_FACTS.nativeTextOverlay.burn).toBe(true);
    expect(CAPTION_FACTS.spokenCaptions.burn).toBe(true);
  });

  // The one thing no owner preference can flip, because it is a model capability.
  it("never asks the model itself for type", () => {
    expect(CAPTION_FACTS.neverAskTheModelForText).toBe(true);
  });

  // A shot must still argue on its own — the words are a layer, not the ad.
  it("keeps the wordless-shot check without banning text on the ad", () => {
    const words = SHOT_FAILURES.find((f) => f.id === "needs_words_to_work");
    expect(words.test).toMatch(/still sell if no words/i);
    expect(words.fix).toMatch(/Never describe text INSIDE the shot/);
  });

  it("records the endpoints that can burn spoken captions", () => {
    expect(CAPTION_FACTS.falEndpoints.length).toBeGreaterThan(0);
  });
});

/**
 * ⚠️ WHY THE ONE REMAINING GLITCH HAPPENED. The clip that finally worked still smeared
 * a dog into the pet mat at 3.15s. The shot asked for three beats in five seconds, and
 * a video model INTERPOLATES rather than cuts — so a beat it cannot reach smoothly
 * becomes a morph. Fewer beats or more seconds; a better prompt does not help.
 */
describe("beats against seconds", () => {
  // The exact shot that glitched.
  const THREE_BEATS = "A dog settles onto the pad in a living room, then a hand lifts it and drops it into a washing machine, then the dog curls back up on the clean pad.";

  it("counts the beats in the shot that glitched", () => {
    expect(countBeats(THREE_BEATS)).toBe(3);
  });

  it("flags it at 5 seconds", () => {
    expect(unaddressedFailures(THREE_BEATS, { durationSec: 5 })).toContain("too_many_beats");
  });

  it("flags it when no duration is given, since 5s is the default", () => {
    expect(unaddressedFailures(THREE_BEATS)).toContain("too_many_beats");
  });

  it("counts one continuous action as one beat, however many verbs it uses", () => {
    // "lifts it and drops it in" is ONE move, not two.
    expect(countBeats("A hand lifts the pad off the floor and drops it into an open washing machine.")).toBe(1);
  });

  it("passes a single-beat shot at 5 seconds", () => {
    const shot = "In an ordinary living room a dog walks over and settles onto the pad, which stays whole in frame.";
    expect(unaddressedFailures(shot, { durationSec: 5 })).not.toContain("too_many_beats");
  });

  it("buys a second beat with 10 seconds", () => {
    const two = "A dog settles onto the pad in a living room, then a hand lifts it into the washing machine.";
    expect(countBeats(two)).toBe(2);
    expect(unaddressedFailures(two, { durationSec: 10 })).not.toContain("too_many_beats");
    expect(unaddressedFailures(two, { durationSec: 5 })).toContain("too_many_beats");
  });

  it("budgets one beat per five seconds", () => {
    expect(beatBudget(5)).toBe(BEATS_PER_5_SEC);
    expect(beatBudget(10)).toBe(BEATS_PER_5_SEC * 2);
    // Nonsense in, still a usable floor out — never zero, which would fail everything.
    expect(beatBudget(0)).toBeGreaterThanOrEqual(1);
    expect(beatBudget(undefined)).toBeGreaterThanOrEqual(1);
  });

  it("counts nothing in an empty shot", () => {
    expect(countBeats("")).toBe(0);
    expect(countBeats(null)).toBe(0);
  });

  it("explains the trade in the block, since the model writes the shot", () => {
    const block = renderVideoAdBlock();
    expect(block).toMatch(/ONE continuous action per 5 seconds/);
    expect(block).toMatch(/INTERPOLATES/);
    // And why a glitch is worse than it looks.
    expect(block).toMatch(/test unreadable/);
  });

  /**
   * ⚠️ THE SHOT THAT GOT THROUGH, live 2026-08-12, written by Blot itself and approved by
   * every check in this file. Kept verbatim: the counter said two beats, a viewer sees
   * three, and the reason was a missing conjugation — "ENDING on the pad clean and back on
   * the floor" where the pattern only matched "ends". Third time this file has been bitten
   * by a bare verb stem.
   */
  describe("the undercounted 10s shot", () => {
    const LIVE = "In a warm, minimal living room with light wood floors and soft natural "
      + "light, the Ellie Pad lies flat and centered on the floor, looking completely "
      + "intentional as home decor. A small dog walks in, sniffs it, and settles down on it "
      + "comfortably. Then a hand lifts the pad and drops it into an open washing machine "
      + "nearby. Camera holds steady throughout, ending on the pad clean and back on the floor.";

    it("counts the relocating end, however the verb is conjugated", () => {
      expect(countBeats(LIVE)).toBe(3);
      // The bug in one line: the participle has to count the same as the finite verb.
      expect(countBeats("A hand drops it in, ending back on the floor"))
        .toBe(countBeats("A hand drops it in, it ends back on the floor"));
    });

    it("no longer passes at 10 seconds", () => {
      expect(unaddressedFailures(LIVE, { durationSec: 10 })).toContain("too_many_beats");
    });
  });
});

/**
 * ⚠️ A RESULT IS NOT AN ACTION. The same live shot asked for the pad to be "clean and back
 * on the floor" after going into a washing machine — a wash, in ten seconds of continuous
 * footage. No beat budget catches this, because the problem is not how MANY things happen,
 * it is that one of them takes an hour.
 */
describe("implied cut", () => {
  const WASH_AND_RETURN = "A hand lifts the pad and drops it into an open washing machine, "
    + "ending on the pad clean on the floor.";

  it("flags an outcome the clip cannot reach in real time", () => {
    expect(unaddressedFailures(WASH_AND_RETURN, { durationSec: 10 })).toContain("implied_cut");
  });

  it("is not bought off with more seconds, unlike a beat", () => {
    // Every duration, because the fix is to cut the outcome, not to fund it.
    for (const secs of [5, 10, 15, 30]) {
      expect(unaddressedFailures(WASH_AND_RETURN, { durationSec: secs })).toContain("implied_cut");
    }
  });

  it("leaves the good version alone — the action WITHOUT the outcome", () => {
    const good = "A hand lifts the pad off the floor and drops it into an open washing "
      + "machine, ending with the whole pad in the drum.";
    expect(unaddressedFailures(good, { durationSec: 5 })).not.toContain("implied_cut");
  });

  /**
   * ⚠️ ORDER MATTERS, and getting it wrong would ban a perfectly good shot. "The clean pad
   * is lifted into the machine" is ONE continuous action and exactly what we want; it just
   * happens to contain the word "clean". The state word only counts AFTER the product goes in.
   */
  it("does not trip on a product that is already clean going in", () => {
    const fine = "A clean, folded pad is lifted off the floor and dropped into the open "
      + "washing machine, ending with it whole in the drum.";
    expect(unaddressedFailures(fine, { durationSec: 5 })).not.toContain("implied_cut");
  });

  it("says the fix is to show the action and stop", () => {
    const f = SHOT_FAILURES.find((x) => x.id === "implied_cut");
    expect(f.fix).toMatch(/End the moment/);
    expect(f.why).toMatch(/TIME JUMP/);
  });
});

/**
 * ⚠️ A SHOT THAT ASKS FOR TWO IMPOSSIBLE THINGS, and the model resolves it by dropping the
 * one that mattered. Live 2026-08-13, verbatim: "lowers it into the open washing machine drum
 * ... pad whole and centered in frame the entire time". Going into a drum means being partly
 * hidden by the drum, so it kept the pad visible instead — hovering flat above a CLOSED
 * machine. The demonstration, which was the whole ad, silently never happened.
 *
 * Rewording the tool's description did NOT fix it: the next draft copied the clause straight
 * back out of the conversation, because an in-context precedent beats a schema note. Hence a
 * check rather than a nicer instruction.
 */
describe("visibility contradiction", () => {
  const LIVE = "In a bright, clean laundry room with white walls and natural light, a hand "
    + "holds the Ellie Pad and slowly lowers it into the open washing machine drum, ending with "
    + "the pad settling flat inside the open drum, pad whole and centered in frame the entire time.";

  it("catches the shot that hovered instead of demonstrating", () => {
    expect(unaddressedFailures(LIVE, { durationSec: 5 })).toContain("visibility_contradiction");
  });

  /**
   * ⚠️ "THE WHOLE PAD IN THE DRUM" MUST STAY LEGAL. It is exactly what we want, and it
   * contains the word "whole" — so the check keys on the ALWAYS qualifier ("the entire time",
   * "throughout"), never on "whole" alone. Getting this backwards would ban the good shot.
   */
  it("leaves a whole-product ENDING alone", () => {
    for (const good of [
      "In a laundry room a hand lowers the pad into the open washing machine drum, ending with the pad settling inside the drum.",
      "A hand lowers the pad into the open drum, ending with the whole pad resting in the drum.",
      "A hand drops the folded pad into the laundry basket, ending on the pad inside it.",
    ]) {
      expect(unaddressedFailures(good, { durationSec: 5 })).not.toContain("visibility_contradiction");
    }
  });

  // The always-clause is only a contradiction when something is being put INSIDE something.
  it("does not fire when nothing goes into anything", () => {
    const onFloor = "A dog settles onto the pad on a wood floor, the pad whole and centered in frame the entire time.";
    expect(unaddressedFailures(onFloor, { durationSec: 5 })).not.toContain("visibility_contradiction");
  });

  it("tells the model to drop the clause, not the action", () => {
    const f = SHOT_FAILURES.find((x) => x.id === "visibility_contradiction");
    expect(f.fix).toMatch(/Keep the action, drop the always-visible clause/);
  });
});

/**
 * ⚠️ WHAT MORE SECONDS DO NOT BUY. After the beat budget bought a 10s clip, it still
 * glitched — and worse: at 4.18s the dog read as being put INTO the washing machine.
 * The model interpolates every frame, so it cannot cut a subject out of shot or cut to
 * another room. It invents a path, and the path is the artifact.
 */
describe("one subject, one place", () => {
  // The exact 10s shot that produced the dog-in-the-washer frame.
  const RELOCATES = "A small dog steps off the pad in a real living room. A hand picks it up, walks it to the laundry room, and drops it into a washing machine. The clip ends back in the living room with the clean pad on the floor.";

  it("flags the shot that rendered the dog into the washing machine", () => {
    expect(unaddressedFailures(RELOCATES, { durationSec: 10 })).toContain("location_or_subject_change");
  });

  it("still flags it at any length, because seconds do not buy a cut", () => {
    for (const durationSec of [5, 10, 15]) {
      expect(unaddressedFailures(RELOCATES, { durationSec })).toContain("location_or_subject_change");
    }
  });

  // The under-count that let it through: no "then" anywhere, just commas.
  it("counts comma-chained actions, which is how a four-beat shot passed at 10s", () => {
    expect(countBeats(RELOCATES)).toBeGreaterThan(2);
  });

  it("flags a subject leaving the frame", () => {
    expect(unaddressedFailures("The dog walks away and the pad sits alone.", { durationSec: 5 }))
      .toContain("location_or_subject_change");
  });

  it("passes the same argument told in one place", () => {
    const oneSubjectOnePlace = "In an ordinary living room a small dog circles once and settles onto the pad, ending with the whole pad in frame.";
    expect(unaddressedFailures(oneSubjectOnePlace, { durationSec: 5 })).toEqual([]);
  });

  it("passes the wash moment told in one place", () => {
    const wash = "At an open washing machine a hand pushes the folded pad inside and shuts the door, the whole pad in frame as it goes.";
    expect(unaddressedFailures(wash, { durationSec: 5 })).toEqual([]);
  });

  /**
   * ⚠️ NAMING A PLACE IS NOT MOVING TO IT, and getting this wrong cost the ad its best
   * shot. Live 2026-08-12 the check matched the bare words "laundry room", so
   * "In a laundry room, a hand lowers the pad into the open drum" — one subject, one
   * place, one action, and the only clip that has rendered clean — was rejected as a
   * location change. Blot then reasoned its way to a WORSE shot to satisfy the check:
   * holding the pad over the machine instead of putting it in, which demonstrates nothing.
   *
   * A false positive in a creative guard does not cost a warning, it costs the creative.
   */
  describe("a place the shot is SET IN", () => {
    it("passes the drum shot even though it names the laundry room", () => {
      const set = "In a laundry room, a hand lowers the Ellie Pad into the open washing "
        + "machine drum and the door swings closed. The pad stays whole in frame.";
      expect(unaddressedFailures(set, { durationSec: 5 })).toEqual([]);
    });

    it("passes a laundry room floor as a setting", () => {
      const floor = "The Ellie Pad flat on a laundry room floor, a hand picks it up and "
        + "holds it over the open washing machine.";
      expect(unaddressedFailures(floor, { durationSec: 5 })).not.toContain("location_or_subject_change");
    });

    // The distinction in one pair: same room named, only one of them travels there.
    it("still flags actually going there", () => {
      expect(unaddressedFailures("A hand carries the pad to the laundry room.", { durationSec: 5 }))
        .toContain("location_or_subject_change");
      expect(unaddressedFailures("In the laundry room a hand folds the pad.", { durationSec: 5 }))
        .not.toContain("location_or_subject_change");
    });

    it("flags a move to any other room, not just the laundry", () => {
      for (const shot of [
        "then the dog trots into the kitchen",
        "a hand takes it out to the yard",
        "the shot moves through to the next room",
      ]) {
        expect(unaddressedFailures(shot, { durationSec: 10 })).toContain("location_or_subject_change");
      }
    });
  });

  it("tells the model, since the model writes the shot", () => {
    const block = renderVideoAdBlock();
    expect(block).toMatch(/ONE SUBJECT, ONE PLACE/);
    expect(block).toMatch(/cannot cut/);
  });
});

/**
 * ⚠️ THE PLAN SIDE MUST BE HELD TO THIS FILE'S BAR TOO.
 *
 * The campaign build and the creative refresh both animate an approved still through
 * generateProductMotionVideo, and for a while that function carried its OWN motion
 * constant reading "the camera slowly pushes in on the product" — the exact shot the
 * chat path had just been fixed to refuse. Two copies of "what an acceptable motion is"
 * is one copy that drifts, so the motion now lives here and these tests are what keep
 * it honest.
 */
describe("the motion the plan side uses", () => {
  it("passes this file's own bar, in the mode it runs in", () => {
    expect(unaddressedFailures(APPROVED_FRAME_MOTION, { durationSec: 5, mode: "approved_frame" }))
      .toEqual([]);
  });

  // The regression that matters: a push-in ends on a crop, and the last frame is what
  // the viewer is left holding.
  it("does not push in", () => {
    expect(APPROVED_FRAME_MOTION).not.toMatch(/push(es)?[- ]?in|zoom in/i);
  });

  it("says the product stays whole to the last frame", () => {
    expect(APPROVED_FRAME_MOTION).toMatch(/entirely in frame|never cropped|last frame/i);
  });

  it("asks for no burned-in text, matching the no-words rule", () => {
    expect(APPROVED_FRAME_MOTION).toMatch(/no added text/i);
    expect(unaddressedFailures(APPROVED_FRAME_MOTION, { mode: "approved_frame" }))
      .not.toContain("needs_words_to_work");
  });

  // Proof the old constant WOULD have failed — otherwise this suite is decoration.
  it("would have flagged the push-in it replaced", () => {
    const old = "Subtle, premium product motion: the camera slowly pushes in on the product with a gentle parallax. The product stays sharp and centered.";
    expect(unaddressedFailures(old, { durationSec: 5, mode: "approved_frame" }))
      .toContain("product_lost_in_frame");
  });
});

/**
 * The two modes exist because a clip built from nothing and a clip animating an
 * ALREADY-APPROVED still cannot be judged the same way: i2v cannot add an action, so
 * camera-only motion is inherent there rather than lazy.
 */
describe("clip modes", () => {
  const CAMERA_ONLY = "The camera eases back from the product, ending with all of it in frame.";

  it("excuses camera-only motion when animating an approved still", () => {
    expect(unaddressedFailures(CAMERA_ONLY, { durationSec: 5, mode: "approved_frame" }))
      .not.toContain("motion_without_purpose");
  });

  it("still demands a demonstration from a clip built from scratch", () => {
    expect(unaddressedFailures("The camera drifts slowly across the product.", { durationSec: 5 }))
      .toContain("motion_without_purpose");
  });

  // ⚠️ The one that is NOT excused: an approved still does not make a cropped last
  // frame acceptable.
  it("never excuses losing the product, approved still or not", () => {
    const crops = "The camera pushes in on the product.";
    for (const mode of CLIP_MODES) {
      expect(unaddressedFailures(crops, { durationSec: 5, mode })).toContain("product_lost_in_frame");
    }
  });

  it("does not fault a designed still for looking designed", () => {
    const designed = "A slow pull-back across the studio-lit product, ending on the whole frame.";
    expect(unaddressedFailures(designed, { durationSec: 5, mode: "approved_frame" }))
      .not.toContain("reads_as_a_commercial");
    // But a from-scratch clip still has to look native.
    expect(unaddressedFailures(designed, { durationSec: 5 })).toContain("reads_as_a_commercial");
  });

  it("defaults to the strict mode, so a new caller is not silently excused", () => {
    const drift = "The camera drifts over the product.";
    expect(unaddressedFailures(drift, { durationSec: 5 }))
      .toEqual(unaddressedFailures(drift, { durationSec: 5, mode: "scene" }));
  });
});
