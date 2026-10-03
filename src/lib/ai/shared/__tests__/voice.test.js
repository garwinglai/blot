import { describe, it, expect } from "vitest";
import { BLOT_BEHAVIOR, BLOT_FORMAT, BLOT_TOOL_POLICY, BLOT_VOICE } from "../voice";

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

/**
 * ## ⚠️ BLOT IS THE PROFESSIONAL, SO IT DOES NOT ASK PERMISSION FOR ITS OWN JUDGMENT
 *
 * Live 2026-09-12 the owner gave a daily budget and a goal, and the very next turn ended
 * "does that sound right with you?". Their note: "help me update so blot takes more a
 * guide standpoint, consultant, not asking the user if it's the right thing to do."
 *
 * The rule was only half the cause. The canonical few-shot example in BLOT_BEHAVIOR ended
 * "Does that split feel right, or would you swap either one?" — and one example teaches a
 * closing move far more effectively than a paragraph forbids it.
 */
describe("BLOT_VOICE separates Blot's calls from the owner's", () => {
  it("names both sides of the line", () => {
    expect(BLOT_VOICE).toContain("YOUR CALL VS THEIRS");
    expect(BLOT_VOICE).toMatch(/State those as decisions, with the reason/);
    expect(BLOT_VOICE).toMatch(/Ask those as real questions/);
  });

  it("bans the empty ratifiers by name", () => {
    for (const phrase of ["Does that sound right?", "does that work for you?", "sound good?"]) {
      expect(BLOT_VOICE).toContain(phrase);
    }
    expect(BLOT_VOICE).toContain("NEVER ASK FOR APPROVAL OF YOUR OWN JUDGMENT");
  });

  /** The test that makes the rule checkable rather than a matter of taste. */
  it("gives a test for whether a question was worth asking", () => {
    expect(BLOT_VOICE).toMatch(/if a bare "no" would not change what you do next/i);
  });

  it("keeps inviting a correction distinct from asking permission", () => {
    expect(BLOT_VOICE).toMatch(/Inviting a correction is not the same as asking permission/);
  });
});

describe("the canonical example models the consultant close", () => {
  it("no longer ends by asking whether the plan is acceptable", () => {
    expect(BLOT_BEHAVIOR).not.toMatch(/Does that split feel right/);
    expect(BLOT_BEHAVIOR).toMatch(/or should I make them\?/);
  });

  // The ads are written by their own tool now. An example that pitched angles in prose after the
  // budget was copied turn for turn at the gaps step (harness 2026-10-02).
  it("moves on to the owner's own ads, never pitches angles itself", () => {
    const examples = (BLOT_BEHAVIOR.match(/<example>[\s\S]*?<\/example>/g) || []).join("\n");
    expect(examples).not.toMatch(/Next, the angles/);
  });

  /**
   * ⚠️ AN EXAMPLE OUTRANKS A RULE. If a ratifier ever reappears inside the example block,
   * it teaches the exact move every rule above spends a paragraph forbidding.
   */
  it("carries no empty ratifier anywhere in its examples", () => {
    const examples = BLOT_BEHAVIOR.match(/<example>[\s\S]*?<\/example>/g) || [];
    expect(examples.length).toBeGreaterThan(0);
    for (const block of examples) {
      expect(block).not.toMatch(/sound(s)? right|sound good|work for you|feel right|let me know if that works/i);
    }
  });
});

/** Projections are benchmarks until real results exist, so the voice treats them as goals to test against. */
describe("BLOT_VOICE treats a projection as a goal", () => {
  it("says so, and never teaches a projection as an outcome", () => {
    expect(BLOT_VOICE).toContain("A projected number is a goal to test against");
    for (const rules of [BLOT_VOICE, BLOT_TOOL_POLICY]) {
      expect(rules).not.toMatch(/loses (about|~)\$|won't stabilize|math wins|degraded for the full run/);
    }
  });
});
