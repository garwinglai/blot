/**
 * The owner's message has to say WHICH card they clicked.
 *
 * Every card sends the same four words, so three clicks in a row produced three identical
 * "What's this about?" bubbles with nothing in the scrollback to tell them apart.
 */

import { describe, it, expect } from "vitest";
import { withTopic } from "../reportMoveParts";

describe("tagging a card opener with its topic", () => {
  it("quotes the title after the question", () => {
    expect(withTopic("What's this about?", "What share of leads become customers?"))
      .toBe('What\'s this about? "What share of leads become customers?"');
  });

  it("keeps two different cards distinguishable", () => {
    const a = withTopic("What's this about?", "Confirm these leads were real buyers");
    const b = withTopic("What's this about?", "What share of leads become customers?");
    expect(a).not.toBe(b);
  });

  // The detail paragraph is the briefing and reaches Blot through the card's id. Only the title,
  // which is the topic, belongs in the owner's own message.
  it("carries the title alone, not the card's body", () => {
    const out = withTopic("What's this about?", "Check the Ellie Pad page before you relaunch");
    expect(out).toContain("Check the Ellie Pad page before you relaunch");
    expect(out.length).toBeLessThan(100);
  });

  it("falls back to the bare question when a card has no title", () => {
    for (const missing of [null, undefined, ""]) {
      expect(withTopic("What's this about?", missing)).toBe("What's this about?");
    }
  });

  it("works for the proceed opener too", () => {
    expect(withTopic("Okay, I'm ready. What's next?", "Refresh the creative"))
      .toBe('Okay, I\'m ready. What\'s next? "Refresh the creative"');
  });
});
