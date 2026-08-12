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
    expect(p).toMatch(/Square 1:1 crop/);
    expect(p).not.toMatch(/9:16/);
  });

  it("the tail alone carries the crop, since it is appended last", () => {
    expect(craftTail("vertical")).toMatch(/Vertical 9:16 crop/);
    expect(craftTail("square")).toMatch(/Square 1:1 crop/);
  });

  it("defaults to square", () => {
    expect(craftTail(undefined)).toMatch(/Square 1:1 crop/);
  });
});
