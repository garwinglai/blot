import { describe, it, expect } from "vitest";
import {
  ALL_PHRASES,
  PLAN_PHRASES,
  pickFromPool,
  pickThinkingPhrase,
} from "../thinkingPhrases";

/**
 * The phrases are the only thing on screen during the slowest part of the
 * product, so the two properties that make the wait bearable are worth pinning:
 * there are enough of them, and you don't see one twice in a sitting.
 */

describe("thinking phrases", () => {
  it("has enough phrases that a long turn doesn't visibly loop", () => {
    // At a 3s cycle, 20 phrases is a full minute before the pool is even spent.
    expect(ALL_PHRASES.length).toBeGreaterThanOrEqual(40);
    expect(PLAN_PHRASES.length).toBeGreaterThanOrEqual(12);
  });

  it("has no duplicates within a pool", () => {
    // A duplicate defeats the shuffle bag: the same words can come up twice in
    // one pass and the no-repeat guarantee quietly stops holding.
    expect(new Set(PLAN_PHRASES).size).toBe(PLAN_PHRASES.length);
  });

  it("never repeats a phrase until the pool is exhausted", () => {
    const drawn = [];
    for (let i = 0; i < PLAN_PHRASES.length; i++) drawn.push(pickFromPool(PLAN_PHRASES));
    expect(new Set(drawn).size).toBe(PLAN_PHRASES.length);
  });

  it("does not repeat across the bag refill boundary", () => {
    // The one case a shuffle bag can still stutter: the phrase that emptied the
    // old bag coming straight back out of the new one.
    const drawn = [];
    for (let i = 0; i < PLAN_PHRASES.length * 3; i++) drawn.push(pickFromPool(PLAN_PHRASES));
    for (let i = 1; i < drawn.length; i++) {
      expect(drawn[i], `repeat at index ${i}`).not.toBe(drawn[i - 1]);
    }
  });

  it("returns an intent-specific phrase when the intent has a pool", () => {
    expect(PLAN_PHRASES).toContain(pickThinkingPhrase("plan"));
  });

  it("falls back to the general pool for an unknown intent", () => {
    expect(ALL_PHRASES).toContain(pickThinkingPhrase("no_such_intent"));
  });

  it("keeps UI copy free of em dashes and semicolons", () => {
    for (const phrase of [...ALL_PHRASES, ...PLAN_PHRASES]) {
      expect(phrase, phrase).not.toMatch(/[—;]/);
    }
  });
});
