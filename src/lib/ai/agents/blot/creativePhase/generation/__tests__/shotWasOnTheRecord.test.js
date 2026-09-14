/**
 * The shot that was described in the same breath as the bill.
 *
 * ⚠️ THE REAL SESSION. Dogfooded 2026-08-17 on the Lolliday account. Requiring a
 * direction had just been added, so that nothing would be drawn that nobody had
 * described. The owner said "I don't have anything particular in mind, just leave
 * the shot to you", and one turn later:
 *
 *   "New shot for Ad 2. A lush editorial floral arrangement, overflowing blooms
 *    in soft pinks and creamy whites set against a dreamy event tablescape with
 *    warm ambient light."
 *
 * The requirement was satisfied and entirely beside the point: the model wrote
 * the direction itself, in the turn that spent the credits, and the owner read it
 * as a receipt. A required field the model can fill from nowhere is a formality.
 *
 * The fix is a turn boundary — the cheapest proof a human saw the words.
 */

import { describe, it, expect } from "vitest";
import { shotWasOnTheRecord, distinctiveWords } from "../shotWasOnTheRecord";

const INVENTED =
  "a lush editorial floral arrangement, overflowing blooms in soft pinks and creamy "
  + "whites set against a dreamy event tablescape with warm ambient light";

describe("a shot invented in the spending turn", () => {
  it("is refused when nothing like it was said", () => {
    const history = [
      { role: "user", content: "Redraw the ad image. Keep the words." },
      { role: "user", content: "I don't have anything particular in mind, just leave the shot to you." },
    ];
    expect(shotWasOnTheRecord(INVENTED, history)).toBe(false);
  });

  it("is refused when the direction is empty", () => {
    expect(shotWasOnTheRecord("", [{ role: "user", content: "redraw it" }])).toBe(false);
    expect(shotWasOnTheRecord(null, [{ role: "user", content: "redraw it" }])).toBe(false);
  });
});

describe("a shot the owner described", () => {
  it("runs straight through", () => {
    const history = [
      {
        role: "user",
        content: "make the shot a clean overhead desk with a phone showing a rising chart, warm morning light",
      },
    ];
    expect(shotWasOnTheRecord(
      "clean overhead desk, phone showing a rising chart, warm morning light",
      history,
    )).toBe(true);
  });

  // ⚠️ THE FALSE BLOCK THAT WOULD HURT. Blot restating the owner in its own words
  // is legitimate and constant — the threshold has to leave room for it, or every
  // ordinary redraw stalls on a confirmation nobody needed.
  it("survives Blot tightening the owner's phrasing", () => {
    const history = [{ role: "user", content: "shoot it outdoors on a rooftop at dusk, no people" }];
    expect(shotWasOnTheRecord("outdoors on a rooftop at dusk, empty of people", history)).toBe(true);
  });

  it("accepts a one-word ask the owner really made", () => {
    const history = [{ role: "user", content: "try it outdoors" }];
    expect(shotWasOnTheRecord("outdoors", history)).toBe(true);
  });
});

describe("a shot Blot proposed and the owner agreed to", () => {
  // The whole point of counting BOTH roles: this is the flow the gate is meant to
  // create, and it has to pass on the second call or the loop never completes.
  it("runs once it has survived a turn", () => {
    const history = [
      { role: "user", content: "leave the shot to you" },
      {
        role: "assistant",
        content:
          "I'd draw a lush floral arrangement on an event tablescape, soft pinks and creamy "
          + "whites, warm ambient light. Want that or something else?",
      },
      { role: "user", content: "yes, go with that" },
    ];
    expect(shotWasOnTheRecord(
      "lush floral arrangement on an event tablescape, soft pinks and creamy whites, warm ambient light",
      history,
    )).toBe(true);
  });
});

describe("failing open", () => {
  // A check that cannot run must not refuse every redraw — same rule as ownerQuote.
  it("passes when there is no history to check against", () => {
    expect(shotWasOnTheRecord("outdoors at dusk", [])).toBe(true);
    expect(shotWasOnTheRecord("outdoors at dusk", null)).toBe(true);
  });

  // ⚠️ AND WHY THE CALLER MUST APPEND THIS TURN'S MESSAGE. `history` holds prior
  // turns only, so on the first message of a conversation it is empty and the
  // fail-open above swallowed the gate whole — someone opening a fresh chat and
  // clicking Regenerate hit the one path that skipped the check. Live 2026-08-17:
  // "just leave the shot to you" generated on the spot. The record the caller
  // builds is history PLUS the current user message.
  it("catches the invention once this turn's message is in the record", () => {
    const record = [
      { role: "user", content: "Redraw the ad image. Keep the words. I don't have anything particular in mind, just leave the shot to you." },
    ];
    expect(shotWasOnTheRecord("lush florals, styled event table, warm candlelight", record)).toBe(false);
  });
});

describe("distinctiveWords", () => {
  it("drops filler that would make any two phrases look alike", () => {
    const words = distinctiveWords("if your ads don't earn back the fee we refund it");
    expect(words).not.toContain("the");
    expect(words).not.toContain("your");
    expect(words).toContain("refund");
    expect(words).toContain("ads");
  });

  it("ignores punctuation and case so quoting style never decides it", () => {
    expect(distinctiveWords("3-Month CHALLENGE!")).toEqual(distinctiveWords("3 month challenge"));
  });
});
