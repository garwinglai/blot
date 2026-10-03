/**
 * Which ad a per-ad action is about.
 *
 * The removed third source is the point of these tests. Both regenerate tools
 * used to fall back to phase_state.last_active_ad_index — a value that outlives
 * the user's attention. Live 2026-08-13: the owner clicked Regenerate on ad 2 and
 * the edit landed on ad 1, because that leftover said 0.
 */
import { describe, it, expect } from "vitest";
import { resolveAdIndex } from "../resolveAdIndex";

describe("resolveAdIndex", () => {
  it("uses the index the model passed, because the user named an ad", () => {
    expect(resolveAdIndex({ explicit: 2, ctxActive: 0 })).toBe(2);
  });

  it("keeps the open ad when the model passes another one the owner never named (live test 2026-10-03)", () => {
    const msg = "Regenerate the entire ad, including what it argues.";
    expect(resolveAdIndex({ explicit: 9, ctxActive: 6, userMessage: msg })).toBe(6);
    expect(resolveAdIndex({ explicit: 9, ctxActive: 6, userMessage: "now redo ad 10 too" })).toBe(9);
    expect(resolveAdIndex({ explicit: 9, ctxActive: null, userMessage: msg })).toBe(9);
  });

  it("falls to the surface's index, because the user acted on a specific ad", () => {
    expect(resolveAdIndex({ explicit: null, ctxActive: 1 })).toBe(1);
  });

  it("keeps ad 0, which is a real ad and not an absent value", () => {
    expect(resolveAdIndex({ explicit: 0 })).toBe(0);
    expect(resolveAdIndex({ ctxActive: 0 })).toBe(0);
  });

  // ⚠️ THE WHOLE FIX. Null means "ask which ad" — and that branch was unreachable
  // while a stale index was there to catch first. Both callers already have the
  // right words for it.
  it("returns null rather than guessing when nothing says which ad", () => {
    expect(resolveAdIndex({})).toBeNull();
    expect(resolveAdIndex({ explicit: null, ctxActive: null })).toBeNull();
    expect(resolveAdIndex()).toBeNull();
  });

  it("ignores values that are not real indexes", () => {
    expect(resolveAdIndex({ explicit: -1, ctxActive: null })).toBeNull();
    expect(resolveAdIndex({ explicit: 1.5 })).toBeNull();
    expect(resolveAdIndex({ explicit: "1" })).toBeNull();
    expect(resolveAdIndex({ explicit: NaN })).toBeNull();
  });

  it("falls through a bad explicit index to the surface rather than to nothing", () => {
    expect(resolveAdIndex({ explicit: -1, ctxActive: 3 })).toBe(3);
  });
});
