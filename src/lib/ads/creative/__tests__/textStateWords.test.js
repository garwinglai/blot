import { describe, it, expect } from "vitest";
import { namesTextState, stripTextState, TEXT_STATE_CORRECTION } from "../textStateWords";

/** The scene that actually shipped, trimmed to the clause that did the damage. */
const LIVE_SCENE =
  'A close-up of the Blot approval card on a white ground, showing a generated ad '
  + 'thumbnail and a short illegible headline above it, with the caption "Approve" below.';

describe("namesTextState", () => {
  it("catches the clause that put a garbled word in a shipped ad", () => {
    expect(namesTextState(LIVE_SCENE)).toBe(true);
  });

  it("catches every word an image model letters as itself", () => {
    for (const w of ["illegible", "unreadable", "placeholder", "lorem ipsum", "dummy text", "greeked", "gibberish"]) {
      expect(namesTextState(`a panel with ${w} type across it`), w).toBe(true);
    }
  });

  it("is case insensitive and matches whole words only", () => {
    expect(namesTextState("ILLEGIBLE rows")).toBe(true);
    // Not a state word, just a word containing one.
    expect(namesTextState("the placeholders bracket sits here")).toBe(false);
  });

  /**
   * ⚠️ A brand may genuinely want the word on the frame. Inside quotes it is
   * content the scene asked to have rendered, not a description of a state.
   */
  it("leaves the word alone inside a quoted string", () => {
    expect(namesTextState('a headline reading "Your contract is illegible" on a dark field')).toBe(false);
    expect(namesTextState("a sign reading “Placeholder” above the door")).toBe(false);
  });

  it("still catches an unquoted use in a scene that also quotes strings", () => {
    expect(namesTextState('a card headed "The old way" with illegible rows beneath')).toBe(true);
  });

  it("is quiet on a clean scene", () => {
    expect(namesTextState("even grey rules where lines of type would be, on a deep field")).toBe(false);
    expect(namesTextState("")).toBe(false);
    expect(namesTextState(null)).toBe(false);
  });
});

describe("stripTextState", () => {
  it("deletes the modifier and leaves a valid phrase", () => {
    const fixed = stripTextState(LIVE_SCENE);
    expect(fixed).toContain("a short headline above it");
    expect(fixed).not.toMatch(/illegible/i);
  });

  it("says what to draw instead, rather than what not to draw", () => {
    expect(stripTextState(LIVE_SCENE)).toContain(TEXT_STATE_CORRECTION.trim());
  });

  it("leaves a clean scene completely untouched", () => {
    const clean = "even grey rules where lines of type would be, on a deep plum field";
    expect(stripTextState(clean)).toBe(clean);
  });

  it("does not strip the word out of a string the scene wants rendered", () => {
    const quoted = 'a headline reading "Your contract is illegible" on a dark field';
    expect(stripTextState(quoted)).toBe(quoted);
  });

  it("cleans up the spacing and punctuation a deleted word leaves behind", () => {
    const fixed = stripTextState("a card with blurred, illegible, stacked rows beneath");
    expect(fixed).not.toMatch(/\s{2,}/);
    expect(fixed).not.toMatch(/\s,/);
    expect(fixed).toContain("blurred, stacked rows beneath");
  });

  it("handles more than one occurrence in one scene", () => {
    const fixed = stripTextState("illegible rows on the left and unreadable rows on the right");
    expect(fixed).not.toMatch(/illegible|unreadable/i);
    expect(fixed).toContain("rows on the left and rows on the right");
  });
});
