import { describe, it, expect } from "vitest";
import { ownerJustAffirmed, ownerReallySaid, ownerWords } from "../ownerQuote";

const ask = (content) => ({ role: "assistant", content });
const say = (content) => ({ role: "user", content });

describe("ownerJustAffirmed", () => {
  it("accepts the answers that deadlocked the live build on 2026-08-18", () => {
    // Both of these were refused, because a quote gate cannot be satisfied by
    // words this short and the model was quoting its own paraphrase instead.
    expect(ownerJustAffirmed([
      ask("Should I ignore the Lumi AI graphic for this campaign?"),
      say("yes"),
    ])).toBe(true);
    expect(ownerJustAffirmed([
      ask("Confirm the Lumi AI coffee graphic should be excluded entirely?"),
      say("yes just use the updated version"),
    ])).toBe(true);
  });

  it("is what the quote gate could never do on its own", () => {
    const said = ownerWords([say("yes")]);
    expect(ownerReallySaid(said, "ignore the Lumi AI graphic")).toBe(false);
  });

  it("needs a question — a yes to a statement is agreement, not an answer", () => {
    expect(ownerJustAffirmed([
      ask("I'll draft three shots and show them to you."),
      say("yes"),
    ])).toBe(false);
  });

  it("needs the affirmative to be the owner's LATEST message", () => {
    expect(ownerJustAffirmed([
      ask("Should I ignore the Lumi AI graphic?"),
      say("yes"),
      ask("Here are the shots."),
      say("actually use the coffee one for ad 2"),
    ])).toBe(false);
  });

  it("does not wave through a qualified answer that carries its own instruction", () => {
    expect(ownerJustAffirmed([
      ask("Should I ignore the Lumi AI graphic?"),
      say("yes, but keep the coffee one for ad 2 and use the other for ad 1 please"),
    ])).toBe(false);
  });

  it("rejects a plain no and an unrelated reply", () => {
    const q = ask("Should I ignore the Lumi AI graphic?");
    expect(ownerJustAffirmed([q, say("no")])).toBe(false);
    expect(ownerJustAffirmed([q, say("what does that one look like")])).toBe(false);
  });

  it("takes the common ways people say yes", () => {
    const q = ask("Exclude it?");
    for (const word of ["yep", "yeah", "correct", "confirmed", "go ahead", "sounds good", "do it"]) {
      expect(ownerJustAffirmed([q, say(word)])).toBe(true);
    }
  });

  it("holds still on empty or malformed history", () => {
    expect(ownerJustAffirmed([])).toBe(false);
    expect(ownerJustAffirmed(null)).toBe(false);
    expect(ownerJustAffirmed([say("yes")])).toBe(false);
  });
});
