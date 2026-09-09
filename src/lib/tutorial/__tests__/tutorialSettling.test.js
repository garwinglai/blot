import { describe, it, expect } from "vitest";
import { isTutorialSettling } from "../tutorialSteps";

/**
 * ⚠️ THE TWO FAILURE DIRECTIONS ARE NOT SYMMETRIC, AND THAT IS WHAT THIS SUITE
 * IS FOR. Too little holding is the flash it was built to remove: an owner
 * landing out of /start sees the ordinary composer, then an empty thread, then
 * the walkthrough. Too much holding is a loading card with nothing left to end
 * it — which is somebody locked out of a product they are paying for. So every
 * `true` below has to be answered by something that always arrives.
 */

const settling = (over) =>
  isTutorialSettling({ hinted: false, active: false, answered: true, conversationId: null, ...over });

describe("holding the chat surface for the walkthrough", () => {
  /**
   * ⚠️ THE FIRST RENDER OF AN ORDINARY ACCOUNT MUST NOT WAIT. The platform
   * deliberately paints without waiting on this fetch — see the note in
   * (platform)/layout.jsx about the blanket `if (loading) return null` that was
   * removed — so no hint and no tutorial means no hold, even before any answer.
   */
  it("never holds an account with no hint and no tutorial", () => {
    expect(settling({ answered: false })).toBe(false);
    expect(settling({ answered: true })).toBe(false);
  });

  /** The flash this exists to remove: a browser that expects a walkthrough. */
  it("holds a hinted browser until the fetch answers", () => {
    expect(settling({ hinted: true, answered: false })).toBe(true);
  });

  /**
   * ⚠️ AND STOPS THE MOMENT IT IS WRONG. A hint outlives the tutorial it was
   * written for (finished on another device, reset, an admin visit), so the
   * answer arriving with no tutorial has to end the hold immediately.
   */
  it("releases a stale hint as soon as the answer disagrees", () => {
    expect(settling({ hinted: true, answered: true, active: false })).toBe(false);
  });

  /**
   * ⚠️ THE SECOND GAP: the tutorial is real and known, but its thread does not
   * exist yet. useTutorialConversation is still minting it, and this is the
   * window that used to paint an empty chat.
   */
  it("holds an active tutorial that has no thread yet", () => {
    expect(settling({ active: true, answered: true, conversationId: null })).toBe(true);
  });

  it("releases once the thread exists", () => {
    expect(settling({ active: true, answered: true, conversationId: "c1" })).toBe(false);
  });

  /**
   * ⚠️ A FAILED FETCH STILL COUNTS AS AN ANSWER. SWR settles with the provider's
   * fail-open default, so `answered` goes true and `active` stays false — if a
   * network blip left this true, the loading card would have nothing to end it.
   */
  it("releases on a failed fetch rather than waiting forever", () => {
    expect(settling({ hinted: true, answered: true, active: false, conversationId: null })).toBe(false);
  });

  /**
   * An account already inside the walkthrough reloading mid-step: active, a
   * thread, an answer. Nothing to wait for, so the transcript renders at once.
   */
  it("does not hold a reload mid-tutorial", () => {
    expect(settling({ hinted: true, active: true, answered: true, conversationId: "c1" })).toBe(false);
  });
});
