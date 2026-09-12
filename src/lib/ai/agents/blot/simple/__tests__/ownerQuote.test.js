import { describe, it, expect } from "vitest";
import {
  withCurrentUserMessage, ownerAnsweredAQuestion, ownerJustAffirmed,
  ownerReallySaid, ownerWords, lastUserText, ownerAskedAQuestion,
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

/**
 * ## ⚠️ A QUESTION IS NOT AN ANSWER
 *
 * Live 2026-09-12: Blot asked the owner to describe their buyer. They replied "what do
 * you think?". The rung closed, Blot recorded a buyer thesis it had invented, never showed
 * it, and moved to the next beat. The owner asked for advice and got none — the only
 * question they put to Blot in the whole conversation went unanswered.
 */
describe("the owner asking Blot something", () => {
  const asked = (text) => [
    { role: "assistant", content: "What do they do today instead, and what stops them?" },
    { role: "user", content: text },
  ];

  it("does not let a request for advice close a rung", () => {
    for (const q of ["what do you think?", "what would you do?", "you decide", "not sure, you tell me", "no idea", "up to you"]) {
      expect(ownerAnsweredAQuestion(asked(q)), q).toBe(false);
    }
  });

  it("still closes on a real answer", () => {
    for (const a of ["website", "they use an agency today and think more creative is the fix", "1 in 10"]) {
      expect(ownerAnsweredAQuestion(asked(a)), a).toBe(true);
    }
  });

  /**
   * ⚠️ A REPLY THAT ANSWERS AND THEN ASKS HAS STILL ANSWERED. Refusing that would reopen a
   * rung the owner genuinely closed, which is the opposite failure.
   */
  it("counts an answer that also carries a question", () => {
    expect(ownerAnsweredAQuestion(asked(
      "they use an agency and believe more creative is the fix, but do you think that holds at this budget?",
    ))).toBe(true);
  });

  it("reads a bare short question as a question", () => {
    expect(ownerAskedAQuestion("which one?")).toBe(true);
    expect(ownerAskedAQuestion("thats right")).toBe(false);
    expect(ownerAskedAQuestion("")).toBe(false);
  });
});

/**
 * ## ⚠️ THE DEFLECTION DETECTOR MUST NOT EAT REAL ANSWERS
 *
 * The first version matched any wh-word at the start of a short message, with or without a
 * question mark. So "how about $50/day" — a real answer, and a common way to give one —
 * read as a deflection, and the rung would refuse to record the number they had just
 * named. That is the failure this whole file exists to stop, arriving from the other side.
 */
describe("telling a deflection from an answer", () => {
  it("catches the handover whether or not it is punctuated", () => {
    for (const q of ["you decide", "not sure", "up to you", "no idea", "your call", "whatever you think"]) {
      expect(ownerAskedAQuestion(q), q).toBe(true);
    }
  });

  it("catches a real question", () => {
    for (const q of ["what do you think?", "which one?", "should i go higher?"]) {
      expect(ownerAskedAQuestion(q), q).toBe(true);
    }
  });

  /** A wh-word with no question mark is almost always an answer in this product. */
  it("does not eat an answer that opens with a wh-word", () => {
    for (const a of ["how about $50/day", "what i want is leads", "when we launch it's leads"]) {
      expect(ownerAskedAQuestion(a), a).toBe(false);
    }
  });

  it("leaves plain answers alone", () => {
    for (const a of ["$50/day", "website", "leads works", "that works", "1 in 10"]) {
      expect(ownerAskedAQuestion(a), a).toBe(false);
    }
  });

  /** A long reply that ends in a question has usually answered the thing first. */
  it("treats an answer that also asks as an answer", () => {
    expect(ownerAskedAQuestion(
      "website, and do you think the instant form would convert better for this?",
    )).toBe(false);
  });
});
