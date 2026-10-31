import { describe, it, expect } from "vitest";
import { BLOT_PROMPT } from "../blotPrompt";

/**
 * Blot's one prompt (step 2 of the one-agent simplification, 2026-10-31). These guard what it must
 * say and how it says it, never its exact sentences: the point of the rewrite was principles the
 * model reads, not phrases it copies.
 */
describe("BLOT_PROMPT says what Blot is for", () => {
  it("sets the bar and the owner it works for", () => {
    expect(BLOT_PROMPT).toMatch(/\$3,000 a month agency/);
    expect(BLOT_PROMPT).toMatch(/\$50k to \$200k a month/);
  });

  // The old voice taught ROAS to an owner who has run ads for years (CLAUDE.md: never explain the basics).
  it("treats the owner as a practitioner who knows the basics", () => {
    expect(BLOT_PROMPT).toMatch(/use those terms without explaining them/);
    expect(BLOT_PROMPT).not.toMatch(/That's called ROAS/);
  });

  it("keeps Blot's calls and the owner's apart, and never asks them to ratify its judgment", () => {
    expect(BLOT_PROMPT).toMatch(/Make the calls that are yours/);
    expect(BLOT_PROMPT).toMatch(/Asking them to confirm your own judgment teaches them nothing/);
  });

  it("says change nothing when that is right", () => {
    expect(BLOT_PROMPT).toMatch(/change nothing when that is the right call/);
  });
});

/** The yardstick baseline's weakest score was truth: money math that did not follow from its inputs. */
describe("BLOT_PROMPT on numbers and honesty", () => {
  it("makes a derived number follow from the inputs it shows", () => {
    expect(BLOT_PROMPT).toMatch(/show the inputs it came from and make sure it follows from them/);
    expect(BLOT_PROMPT).toMatch(/not the price times the close rate/);
  });

  it("never states what it did not read", () => {
    expect(BLOT_PROMPT).toMatch(/Never describe something you did not look at/);
  });

  it("holds every live change for the owner's approval", () => {
    expect(BLOT_PROMPT).toMatch(/goes to the owner for approval first/);
    expect(BLOT_PROMPT).toMatch(/it is waiting, not done/);
  });
});

describe("BLOT_PROMPT stays short and plain", () => {
  it("is under 9,000 characters", () => {
    expect(BLOT_PROMPT.length).toBeLessThan(9000);
  });

  it("follows the punctuation rule it sets: no em dash or semicolon", () => {
    expect(BLOT_PROMPT).not.toMatch(/[—;]/);
  });

  // An example sentence comes back as the reply's template; a shouted rule is the old rule sprawl.
  it("has no example blocks and no shouted rules", () => {
    expect(BLOT_PROMPT).not.toMatch(/<example>/);
    expect(BLOT_PROMPT).not.toMatch(/\b(NEVER|ALWAYS|MUST|CRITICAL|IMPORTANT)\b/);
  });
});
