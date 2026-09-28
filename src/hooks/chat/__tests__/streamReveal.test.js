import { describe, it, expect } from "vitest";
import { revealRate } from "../useStreamReveal";

/**
 * The reveal pace, pinned as characters per second, not per frame.
 *
 * ⚠️ A per-frame constant would type twice as fast on a 120Hz display as on
 * 60Hz. The frame-rate test below is the one that actually matters here; the
 * rest is taste.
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
    expect(revealRate(1000)).toBeGreaterThan(150);
    expect(revealRate(1500)).toBe(750);
  });

  /**
   * ⚠️ A MESSAGE THAT ARRIVES WHOLE STILL TYPES. The assembled steps (angle menu, concepts,
   * picture question) land as one chunk; clearing it in 0.8s read as printed, not typed.
   */
  it("types a 1,500-character message that landed at once over several seconds", () => {
    let pos = 0;
    let t = 0;
    const dt = 1 / 60;
    while (pos < 1500 && t < 30) { pos += revealRate(1500 - pos) * dt; t += dt; }
    expect(t).toBeGreaterThan(4);
    expect(t).toBeLessThan(7);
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
    // A per-frame rate would scale with the display: 2 chars/frame is 120/sec
    // at 60Hz and 240/sec at 120Hz. This is 150 either way.
    expect(revealedInOneSecond(120, 200)).toBeCloseTo(150, 6);
  });

  it("is slower than the old 2-chars-per-frame rule on a ProMotion display", () => {
    // 2 chars/frame at 120Hz is 240 chars/sec before catch-up.
    expect(revealedInOneSecond(120, 300)).toBeLessThan(240);
  });
});
