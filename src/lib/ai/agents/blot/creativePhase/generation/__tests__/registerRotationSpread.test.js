/**
 * The rotation spreads across KINDS of picture, not just across names.
 *
 * ⚠️ THREE DIFFERENT DASHBOARDS ARE THE SAME SHOT. The rotation exists because four ads for
 * one product "converged on whichever register read most obvious and came back as four
 * versions of the same shot" — and then it only prevented the literal repeat. The SaaS
 * lists are ordered screens-first, so a set of two to four ads took positions 0-3 and got
 * interfaces for all of them, while `conversation`, `the odd one out` and `diagram /
 * vector` sat unreachable at positions 10-12.
 *
 * ⚠️ AND IT MANUFACTURED THE JARGON THE FRAME CHECKS KEEP CATCHING. A mock screen for an
 * ads product is filled with realistic ads-product content, and realistic means "DTC Growth
 * — Retargeting" and "Summer Launch — Founders 30-45": both drawn live 2026-09-23, both
 * flagged, and the redraw — told to change the register — landed on another screen and
 * wrote it again. A check cannot clear a fault the rotation keeps re-creating.
 */
import { describe, it, expect } from "vitest";
import { registerForAdIndex } from "../buildArtDirectorPrompt";
import { spreadByFamily } from "../businessTypeRegisters";

const set = (type, awareness, n = 4) =>
  Array.from({ length: n }, (_, i) => registerForAdIndex(i, type, { awareness }));

const SCREENS = new Set([
  "one card, close up", "comparison table", "layered mockup", "the workflow",
  "the fix in progress", "interface hero", "the desktop window", "the output",
  "before / after workflow", "annotated screen", "the metric card pair",
  "phone in frame", "screen sequence", "the result",
]);

describe("a software set is not four screenshots", () => {
  /** The exact set that shipped: every one of the first four was an interface. */
  it("breaks up the screens-first ordering that shipped", () => {
    const four = set("saas", "solution_aware");
    expect(four.filter((r) => SCREENS.has(r)).length).toBeLessThanOrEqual(2);
    expect(four).toContain("one card, close up"); // the list's own first pick still leads
  });

  it("never draws the same kind twice running, at either awareness", () => {
    for (const awareness of ["problem_aware", "solution_aware"]) {
      const six = set("saas", awareness, 6);
      for (let i = 1; i < six.length; i += 1) {
        expect(SCREENS.has(six[i]) && SCREENS.has(six[i - 1]), `${awareness} ${six[i - 1]} → ${six[i]}`).toBe(false);
      }
    }
  });

  /**
   * ⚠️ IT ONLY BREAKS UP RUNS. A round-robin across families would give ten screen
   * registers the same weight as one `conversation`, which for a software product is the
   * opposite over-correction: an interface shot is often the right ad, just not three
   * times running.
   */
  it("keeps the interface shot prominent rather than banishing it", () => {
    expect(SCREENS.has(set("saas", "solution_aware")[0])).toBe(true);
  });
});

describe("the business types that were never broken", () => {
  // Nothing in ecommerce or local_service was clustering, so nothing about them should move.
  it("leaves a physical product's rotation where it was", () => {
    expect(set("ecommerce", "problem_aware")).toEqual(["problem moment", "before / after", "payoff in use", "in-situ"]);
  });

  it("leaves a local service's rotation where it was", () => {
    expect(set("local_service", "problem_aware")).toEqual(["the work being done", "big type", "before / after", "the person"]);
  });
});

describe("the spread itself", () => {
  it("keeps every name exactly once", () => {
    const names = ["the workflow", "conversation", "the fix in progress", "the odd one out", "interface hero"];
    expect([...spreadByFamily(names)].sort()).toEqual([...names].sort());
  });

  /**
   * A register added later has no family, so it gets one of its own. Holding a new shot
   * back because a map nobody remembered to update has never heard of it is how a menu
   * quietly shrinks.
   */
  it("treats an unmapped register as its own kind rather than dropping it", () => {
    const out = spreadByFamily(["the workflow", "something brand new", "interface hero"]);
    expect(out).toContain("something brand new");
    expect(out[1]).toBe("something brand new");
  });

  it("copes when every register is the same kind", () => {
    const all = ["the workflow", "interface hero", "annotated screen"];
    expect(spreadByFamily(all)).toEqual(all);
    expect(spreadByFamily([])).toEqual([]);
  });
});
