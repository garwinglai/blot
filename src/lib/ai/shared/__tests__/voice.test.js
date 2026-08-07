import { describe, it, expect } from "vitest";
import { BLOT_FORMAT, BLOT_VOICE } from "../voice";

// BLOT_FORMAT is part of the Anthropic prompt-cache prefix for the unified
// Blot agent, the analyst, and the intake conversation. Drift here
// invalidates warm caches for every active conversation across those
// surfaces — snapshot-test the canonical outputs section so any change is
// an intentional one.

describe("BLOT_FORMAT canonical outputs", () => {
  it("contains the section header", () => {
    expect(BLOT_FORMAT).toContain("CANONICAL OUTPUTS. Match these shapes.");
  });

  it("renders primitive-generated examples without banned chars", () => {
    const idx = BLOT_FORMAT.indexOf("CANONICAL OUTPUTS");
    const section = BLOT_FORMAT.slice(idx);
    // Banned chars per the strategist + shared voice rules.
    expect(section).not.toMatch(/[—–;~…“”‘’]/);
  });

  it("byte-stable snapshot — change is intentional", () => {
    const idx = BLOT_FORMAT.indexOf("CANONICAL OUTPUTS");
    expect(BLOT_FORMAT.slice(idx)).toMatchSnapshot();
  });
});

// Blot told a user "the image was built before the text was saved on file" —
// a sentence about this repo's storage, to a customer, about an ad they pay
// for. The rule that forbids it lives in BLOT_VOICE, and the tool suggestions
// that caused it have to stay clean too.
describe("BLOT_VOICE forbids exposing internal state", () => {
  it("names the rule", () => {
    expect(BLOT_VOICE).toContain("NEVER EXPOSE THE PLUMBING");
    expect(BLOT_VOICE).toContain("GUIDE, DON'T REPORT STATE");
  });

  it("obeys the punctuation rules it sets", () => {
    // Just these two bullets. Neighbouring rules quote em dashes and tildes on
    // purpose (they're the examples of what NOT to write), so a wider window
    // fails on text that is already correct.
    const start = BLOT_VOICE.indexOf("NEVER EXPOSE THE PLUMBING");
    const end = BLOT_VOICE.indexOf("- No metaphors or analogies");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(BLOT_VOICE.slice(start, end)).not.toMatch(/[—–;~…]/);
  });
});
