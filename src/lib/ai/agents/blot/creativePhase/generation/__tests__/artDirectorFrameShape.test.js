/**
 * The SHAPE the art director composes for.
 *
 * ⚠️ This brief said "ONE square Meta feed ad" unconditionally. A video ad's seed frame is
 * generated at 9:16, so on the campaign path the art director was composing for a square
 * while the render handed back a tall frame. Seen live: the drafted scene literally said
 * "Square-format photorealistic scene" and "the square frame", and the clip came out
 * 716x1284 — subject floating, dead wall above, dead floor below.
 *
 * Vertical is a different composition, not a crop: the Reels interface covers the top 14%
 * and bottom 35%, so the subject has to sit in the middle band by design.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";
import { craftTail } from "../artDirectAd";
import { frameShapeFor } from "@/lib/ads/creative/aspectRatio";

const base = {
  product: { title: "Ellie Pad", description: "washable pet pad" },
  business: { business_name: "NomoHaus", industry: "Pet supplies" },
  angle: { label: "Machine washable", hook: "Just toss it in" },
};

describe("square is still the default", () => {
  it("asks for a square feed ad when no shape is given", () => {
    const brief = buildArtDirectorPrompt(base);
    expect(brief).toMatch(/ONE square Meta feed ad/);
  });

  it("asks for a square feed ad with no product photo either", () => {
    const brief = buildArtDirectorPrompt({ ...base, hasProductPhoto: false });
    expect(brief).toMatch(/ONE square Meta feed ad/);
  });
});

describe("vertical, for a clip's seed frame", () => {
  const brief = () => buildArtDirectorPrompt({ ...base, frameShape: "vertical" });

  it("asks for a vertical 9:16 Reels ad", () => {
    expect(brief()).toMatch(/VERTICAL 9:16/);
  });

  it("never calls it square", () => {
    expect(brief()).not.toMatch(/ONE square Meta feed ad/);
  });

  // The composition instruction, not just the number: a tall frame with the subject in
  // the middle is a different picture from a square one.
  it("says where the subject sits, because the app's UI eats the edges", () => {
    const b = brief();
    expect(b).toMatch(/middle band/);
    expect(b).toMatch(/top 14%/);
    expect(b).toMatch(/bottom 35%/);
  });

  // ⚠️ Deliberately NOT "do not describe a square": a named prohibition summons the
  // thing in these prompts. The tall composition is stated positively instead.
  it("states the tall composition positively, never naming the shape it is avoiding", () => {
    expect(brief()).toMatch(/Fill the height/);
    expect(brief()).not.toMatch(/not.{0,20}square/i);
  });

  it("applies with no product photo too", () => {
    const b = buildArtDirectorPrompt({ ...base, frameShape: "vertical", hasProductPhoto: false });
    expect(b).toMatch(/VERTICAL 9:16/);
    expect(b).not.toMatch(/ONE square Meta feed ad/);
  });

  // The rest of the brief must survive: shape is one line, not a rewrite.
  it("keeps the product and angle grounding intact", () => {
    const b = brief();
    expect(b).toMatch(/Ellie Pad/);
    expect(b).toMatch(/Machine washable/);
  });
});

/**
 * Portrait, for a 4:5 feed still.
 *
 * ⚠️ 4:5 USED TO REACH THE PARAMETER AND NOT THE BRIEF, which is the same half-fix
 * that produced the floating-subject video: the render came back taller than it was
 * wide while the art director had written a square. The extra height is only worth
 * having if the shot fills it.
 */
describe("portrait, for a 4:5 feed still", () => {
  const brief = () => buildArtDirectorPrompt({ ...base, frameShape: "portrait" });

  it("asks for a portrait 4:5 feed ad", () => {
    expect(brief()).toMatch(/PORTRAIT 4:5/);
  });

  it("never calls it square, and never confuses it with a Reels clip", () => {
    expect(brief()).not.toMatch(/ONE square Meta feed ad/);
    expect(brief()).not.toMatch(/9:16/);
  });

  it("says to use the height rather than centring a square in it", () => {
    const b = brief();
    expect(b).toMatch(/taller than it is wide/i);
    expect(b).toMatch(/Use the extra height/);
  });

  // Same doctrine as vertical: a named prohibition summons the thing.
  it("states the tall composition positively", () => {
    expect(brief()).not.toMatch(/not.{0,20}square/i);
  });

  it("applies with no product photo too", () => {
    const b = buildArtDirectorPrompt({ ...base, frameShape: "portrait", hasProductPhoto: false });
    expect(b).toMatch(/PORTRAIT 4:5/);
    expect(b).not.toMatch(/ONE square Meta feed ad/);
  });

  it("keeps the product and angle grounding intact", () => {
    expect(brief()).toMatch(/Ellie Pad/);
    expect(brief()).toMatch(/Machine washable/);
  });
});

/**
 * ⚠️ THE RATIO AND THE WORD ARE ONE DECISION, made in one place. They were mapped
 * inline at the call site (`aspectRatio === "9:16" ? "vertical" : "square"`), which
 * is why adding 4:5 to the chat path would silently have written square briefs for
 * portrait renders.
 */
describe("frameShapeFor maps the render's ratio onto the brief's word", () => {
  it("names each shape", () => {
    expect(frameShapeFor("1:1")).toBe("square");
    expect(frameShapeFor("4:5")).toBe("portrait");
    expect(frameShapeFor("9:16")).toBe("vertical");
  });

  it("falls back to square when the render follows its source", () => {
    expect(frameShapeFor(null)).toBe("square");
    expect(frameShapeFor(undefined)).toBe("square");
  });

  it("produces a brief that names the ratio it was given", () => {
    for (const [ratio, marker] of [["1:1", /square/i], ["4:5", /4:5/], ["9:16", /9:16/]]) {
      const b = buildArtDirectorPrompt({ ...base, frameShape: frameShapeFor(ratio) });
      expect(b).toMatch(marker);
    }
  });
});

/**
 * ⚠️ THE ASSEMBLED PROMPT, not just the line I added.
 *
 * frameShape set the brief's OPENING to "vertical 9:16", and the campaign clip still came
 * back composed for a square — because the craft tail, appended LAST, still said "Square
 * 1:1 crop". One prompt, both instructions, and the contradiction sitting in the position
 * that tends to win. Found by reading a stored scene out of the database rather than
 * trusting the diff.
 *
 * artDirectAd assembles brief + tail, so consistency across the PAIR is the property that
 * would have caught it.
 */
describe("the brief and the tail agree with each other", () => {
  const assembled = (frameShape) =>
    `${buildArtDirectorPrompt({ ...base, frameShape })}\n${craftTail(frameShape)}`;

  it("a vertical ad never says square anywhere in the prompt", () => {
    const p = assembled("vertical");
    expect(p).toMatch(/9:16/);
    expect(p).not.toMatch(/square/i);
  });

  it("a square ad never says 9:16 anywhere in the prompt", () => {
    const p = assembled("square");
    expect(p).not.toMatch(/9:16/);
  });

  /**
   * ⚠️ THE CROP MOVED OUT OF THE PROMPT ENTIRELY — 2026-08-15.
   *
   * The tail used to close every prompt with "Square 1:1 crop" / "Vertical 9:16
   * crop", and this file used to assert that. It was always redundant:
   * generateImage and editImage both pass aspect_ratio to the model, which is
   * where Google's docs say the ratio belongs. Saying it again in the text bought
   * nothing, and "crop" invited one — a baseline run came back with the product
   * panel sheared off the bottom edge.
   *
   * So the shape now lives in exactly one place per surface: the PARAMETER for
   * the render, and the brief's opening line for the COMPOSITION. The tail is
   * empty, and these assert that it stays empty.
   */
  it("the tail adds nothing — the ratio is a parameter, not prompt text", () => {
    expect(craftTail("vertical")).toBe("");
    expect(craftTail("square")).toBe("");
    expect(craftTail(undefined)).toBe("");
  });

  // The contrast and legibility guidance the tail used to append lives here now,
  // stated positively and BEFORE the scene is written, so the art director
  // composes to it instead of being argued with afterwards.
  it("states the craft floor in the brief, with and without a product photo", () => {
    for (const hasProductPhoto of [true, false]) {
      const brief = buildArtDirectorPrompt({ ...base, hasProductPhoto });
      expect(brief).toMatch(/strong contrast/i);
      expect(brief).toMatch(/readable at thumbnail size/i);
    }
  });

  it("no prompt talks about cropping, in either shape", () => {
    expect(assembled("square")).not.toMatch(/\bcrop\b/i);
    expect(assembled("vertical")).not.toMatch(/\bcrop\b/i);
  });
});
