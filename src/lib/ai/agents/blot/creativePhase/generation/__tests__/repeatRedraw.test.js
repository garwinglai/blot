/**
 * The refresh button that billed for the same picture twice.
 *
 * ⚠️ THE REAL SESSION. Dogfooded 2026-08-17 on the Blot account, plan a1a71e15.
 * Redraw ad 2, answer "a single dark dashboard card on deep navy, one green line
 * trending up, shot from slightly above". A picture comes back. Hit refresh on
 * the card — the only thing that says "not this one" — and Blot regenerated on
 * the spot, no question asked, and returned another dark dashboard card on deep
 * navy with a green line, shot from slightly above.
 *
 * It had re-read the direction out of the conversation and treated it as still
 * current, which the tool description invites ("SKIP the ask when they already
 * told you"). True of the conversation. False of the moment: a bare redraw AFTER
 * a redraw is a rejection of what that brief produced.
 */

import { describe, it, expect } from "vitest";
import { isRepeatRedraw, redrawFingerprint } from "../repeatRedraw";

const LAST = redrawFingerprint({
  adIndex: 1,
  direction: "a single dark dashboard card on deep navy, one green line trending up",
  overlayMode: "keep",
  overlayText: null,
  reference: null,
});

describe("the second refresh", () => {
  it("refuses the brief that just ran", () => {
    expect(isRepeatRedraw(LAST, {
      adIndex: 1,
      direction: "a single dark dashboard card on deep navy, one green line trending up",
      overlayMode: "keep",
    })).toBe(true);
  });

  it("still refuses when only the punctuation and case moved", () => {
    expect(isRepeatRedraw(LAST, {
      adIndex: 1,
      direction: "A single dark dashboard card on deep navy — one green line trending up.",
      overlayMode: "keep",
    })).toBe(true);
  });

  // ⚠️ THE BARE CASE. Two blind re-rolls in a row is the exact shape of clicking
  // refresh twice, and neither carried an instruction from the owner.
  it("refuses two bare re-rolls in a row", () => {
    const bare = redrawFingerprint({ adIndex: 0 });
    expect(isRepeatRedraw(bare, { adIndex: 0 })).toBe(true);
  });
});

describe("a genuinely new brief goes through", () => {
  it("lets a changed direction run", () => {
    expect(isRepeatRedraw(LAST, {
      adIndex: 1,
      direction: "outdoors, on a rooftop at dusk",
      overlayMode: "keep",
    })).toBe(false);
  });

  // "Same shot, no text" is a real ask and shares every word of the scene.
  it("lets a text-only change run on an unchanged scene", () => {
    expect(isRepeatRedraw(LAST, {
      adIndex: 1,
      direction: "a single dark dashboard card on deep navy, one green line trending up",
      overlayMode: "none",
    })).toBe(false);
  });

  it("lets new words on the same scene run", () => {
    expect(isRepeatRedraw(LAST, {
      adIndex: 1,
      direction: "a single dark dashboard card on deep navy, one green line trending up",
      overlayMode: "keep",
      overlayText: "Stop guessing at Meta",
    })).toBe(false);
  });

  // A reference arriving is the largest possible change of brief, so it must
  // never be mistaken for the run before it.
  it("lets an arriving reference run", () => {
    expect(isRepeatRedraw(LAST, {
      adIndex: 1,
      direction: "a single dark dashboard card on deep navy, one green line trending up",
      overlayMode: "keep",
      reference: "exact",
    })).toBe(false);
  });

  it("never blocks a different ad", () => {
    expect(isRepeatRedraw(LAST, {
      adIndex: 2,
      direction: "a single dark dashboard card on deep navy, one green line trending up",
      overlayMode: "keep",
    })).toBe(false);
  });

  it("never blocks the first redraw of a session", () => {
    expect(isRepeatRedraw(null, { adIndex: 0, direction: "outdoors" })).toBe(false);
    expect(isRepeatRedraw(undefined, { adIndex: 0 })).toBe(false);
  });
});

describe("redrawFingerprint", () => {
  it("defaults the overlay mode so a missing one can't read as a change", () => {
    expect(redrawFingerprint({ adIndex: 0 })).toEqual({
      ad_index: 0,
      direction: null,
      overlay_mode: "keep",
      overlay_text: null,
      reference: null,
    });
  });
});
