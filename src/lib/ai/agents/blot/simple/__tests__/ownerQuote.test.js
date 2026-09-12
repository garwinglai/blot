import { describe, it, expect } from "vitest";
import {
  withCurrentUserMessage, ownerAnsweredAQuestion, ownerJustAffirmed,
  ownerReallySaid, ownerWords, lastUserText,
} from "../ownerQuote";

/**
 * ## ⚠️ EVERY GATE HERE WAS READING A TRANSCRIPT THAT ENDED WITH BLOT
 *
 * /api/chat/stream fetches chat_messages in parallel with the credit check and inserts
 * the user's new row several hundred lines later, so the history every tool receives
 * STOPS AT BLOT'S PREVIOUS REPLY. Both position-sensitive checks below require the last
 * entry to be the user, so both returned false on exactly the turn they exist to
 * recognise — and ownerWords built its haystack from every user message except the one a
 * quote is almost always drawn from.
 */
describe("withCurrentUserMessage", () => {
  const priorTurn = [
    { role: "user", content: "you build it" },
    { role: "assistant", content: "Leads makes more sense here. Go with Leads?" },
  ];

  it("puts what they just typed where the gates look for it", () => {
    const t = withCurrentUserMessage(priorTurn, "leads sounds right");
    expect(t.at(-1)).toEqual({ role: "user", content: "leads sounds right" });
  });

  it("is what turns both gates from false into true", () => {
    expect(ownerAnsweredAQuestion(priorTurn)).toBe(false);
    expect(ownerJustAffirmed(priorTurn)).toBe(false);
    const t = withCurrentUserMessage(priorTurn, "leads sounds right");
    expect(ownerAnsweredAQuestion(t)).toBe(true);
    expect(ownerJustAffirmed(withCurrentUserMessage(priorTurn, "yes"))).toBe(true);
  });

  /** A quote from the current turn is the common case and it could never be verified. */
  it("lets a quote from this turn be checked at all", () => {
    expect(ownerReallySaid(ownerWords(priorTurn), "leads sounds right")).toBe(false);
    const t = withCurrentUserMessage(priorTurn, "leads sounds right");
    expect(ownerReallySaid(ownerWords(t), "leads sounds right")).toBe(true);
  });

  /**
   * ⚠️ IDEMPOTENT. A doubled last turn would make "yes" read as "yes yes" and shift every
   * position this file reasons about.
   */
  it("never appends the same message twice", () => {
    const once = withCurrentUserMessage(priorTurn, "leads sounds right");
    expect(withCurrentUserMessage(once, "leads sounds right")).toHaveLength(once.length);
    // Punctuation and case are not a different message.
    expect(withCurrentUserMessage(once, "Leads sounds right!")).toHaveLength(once.length);
  });

  it("leaves the history alone when there is nothing to add", () => {
    expect(withCurrentUserMessage(priorTurn, "")).toBe(priorTurn);
    expect(withCurrentUserMessage(priorTurn, null)).toBe(priorTurn);
    expect(withCurrentUserMessage(null, "hi")).toEqual([{ role: "user", content: "hi" }]);
  });
});

describe("lastUserText", () => {
  it("hands back their words verbatim, not a normalized form", () => {
    expect(lastUserText([
      { role: "user", content: "yes" },
      { role: "assistant", content: "ok?" },
      { role: "user", content: "  Leads sounds right!  " },
    ])).toBe("Leads sounds right!");
  });

  it("is null when the owner has not spoken", () => {
    expect(lastUserText([{ role: "assistant", content: "hi" }])).toBeNull();
    expect(lastUserText([])).toBeNull();
  });
});
