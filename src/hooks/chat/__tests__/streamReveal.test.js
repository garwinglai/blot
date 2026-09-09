import { describe, it, expect } from "vitest";
import { revealRate } from "../useStreamReveal";

/**
 * The reveal pace, pinned as characters per SECOND.
 *
 * ⚠️ THE REGRESSION THESE GUARD AGAINST IS "PER FRAME". The original hook
 * revealed a fixed number of characters per animation frame, so a 120Hz display
 * typed at double the documented speed. Any future tuning that reintroduces a
 * per-frame constant breaks the frame-rate test below, which is the one that
 * actually matters — the rest is taste.
 */
describe("revealRate", () => {
  it("holds a floor when the buffer is nearly empty", () => {
    expect(revealRate(0)).toBe(55);
    expect(revealRate(20)).toBe(55);
  });

  it("ramps proportionally between the floor and the ceiling", () => {
    // 60 chars waiting / 0.8s = 75 chars/sec
    expect(revealRate(60)).toBe(75);
    expect(revealRate(100)).toBe(125);
  });

  it("caps at the readable ceiling through the body of a reply", () => {
    expect(revealRate(200)).toBe(150);
    expect(revealRate(390)).toBe(150);
  });

  it("lifts the ceiling rather than trailing further than the overflow", () => {
    // Past 400 buffered the cap comes off, so the reveal can never fall
    // arbitrarily far behind a fast model on a long answer.
    expect(revealRate(401)).toBeGreaterThan(150);
    expect(revealRate(800)).toBe(1000);
  });
});

describe("frame rate independence", () => {
  /**
   * One second of wall clock at a given refresh rate, against a buffer the
   * stream keeps topped up — which is the real case during a reply, and the one
   * where the two refresh rates have to agree exactly.
   */
  const revealedInOneSecond = (hz, buffered) => {
    const dt = 1 / hz;
    let pos = 0;
    for (let i = 0; i < hz; i++) pos += revealRate(buffered) * dt;
    return pos;
  };

  it("reveals the same amount per second at 60Hz and 120Hz", () => {
    expect(revealedInOneSecond(60, 200)).toBeCloseTo(revealedInOneSecond(120, 200), 6);
    expect(revealedInOneSecond(60, 20)).toBeCloseTo(revealedInOneSecond(120, 20), 6);
    // The old rule scaled with the display: 2 chars/frame is 120/sec at 60Hz
    // and 240/sec at 120Hz. This is 150 either way.
    expect(revealedInOneSecond(120, 200)).toBeCloseTo(150, 6);
  });

  it("is slower than the old 2-chars-per-frame rule on a ProMotion display", () => {
    // The old hook: 2 chars/frame at 120Hz = 240 chars/sec before catch-up.
    expect(revealedInOneSecond(120, 300)).toBeLessThan(240);
  });
});
