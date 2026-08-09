/**
 * Two buttons, one id, opposite meanings.
 *
 * These pin the distinction rather than the wording. What matters is that "Ask Blot" tells Blot to
 * go and look on the spot instead of offering to, and that "Next" tells it not to re-sell a move
 * the owner already accepted — while neither one lets it spend money without consent.
 */

import { describe, it, expect } from "vitest";
import { parseFocusIntent, focusIntentLine, FOCUS_INTENTS } from "../focusIntent";

describe("parsing the intent off an untrusted request", () => {
  it("accepts the two real intents", () => {
    expect(parseFocusIntent("explain")).toBe("explain");
    expect(parseFocusIntent("proceed")).toBe("proceed");
    expect(FOCUS_INTENTS).toEqual(["explain", "proceed"]);
  });

  it("drops anything else rather than passing it into the prompt", () => {
    for (const bad of [null, undefined, "", "Explain", "delete everything", 1, {}, ["explain"]]) {
      expect(parseFocusIntent(bad)).toBeNull();
    }
  });
});

describe("Ask Blot — answer the why, and go look if looking is what answers it", () => {
  const line = focusIntentLine("explain");

  // The failure this exists to stop: a whole turn spent asking permission to open a web page the
  // owner had just clicked a card to ask about.
  it("forbids offering to look instead of looking", () => {
    expect(line).toMatch(/DO IT on this turn/);
    expect(line).toMatch(/Never offer to look and then wait to be told yes/i);
  });

  it("treats the click itself as the go-ahead to look", () => {
    expect(line).toMatch(/they said\s+yes by pressing the button/i);
  });

  it("still ends on a recommendation, so explaining isn't the whole reply", () => {
    expect(line).toMatch(/what you would do about it/i);
  });
});

describe("Next — do the step, don't re-sell it", () => {
  const line = focusIntentLine("proceed");

  it("asks for a result this turn, not a plan to produce one", () => {
    expect(line).toMatch(/this turn/);
    expect(line).toMatch(/bring back a result rather than a plan/i);
  });

  it("does not re-explain what they just clicked", () => {
    expect(line).toMatch(/Do not re-explain the item they just clicked/i);
  });

  // The line that keeps human-in-the-loop intact. "Next" skips the re-sell, never the approval.
  it("still gates anything that spends money or touches a live campaign", () => {
    expect(line).toMatch(/spends money or changes a live campaign/i);
  });
});

describe("an unknown intent changes nothing", () => {
  // Older clients and every other caller of this route send no intent at all. They must keep the
  // behaviour they had, which is the block's own wording with nothing appended.
  it("adds no directive", () => {
    expect(focusIntentLine(null)).toBe("");
    expect(focusIntentLine(undefined)).toBe("");
    expect(focusIntentLine("something-else")).toBe("");
  });
});

describe("the two directives genuinely differ", () => {
  it("does not hand the same instruction to both buttons", () => {
    expect(focusIntentLine("explain")).not.toBe(focusIntentLine("proceed"));
  });
});
