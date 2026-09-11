import { describe, it, expect } from "vitest";
import {
  PLANNING_SECTIONS,
  PLANNING_BEAT_SECTIONS,
  PLANNING_BLOCK,
  buildPlanningBlock,
} from "../planningBlocks";
import { BEATS } from "../campaignBeat";

/**
 * ## ⚠️ THE DANGER OF SCOPING A MANUAL IS LOSING A RULE SILENTLY
 *
 * A dropped section does not fail. It just quietly stops applying, and the behaviour it
 * governed drifts back — which is exactly how the awareness feature died: a reader was
 * fed a key no writer produced, the test stayed green, and the feature was dead for
 * months. So coverage is asserted here rather than trusted to review.
 */
describe("every section is reachable from some beat", () => {
  it("orphans nothing", () => {
    const reachable = new Set(Object.values(PLANNING_BEAT_SECTIONS).flat());
    const orphans = Object.keys(PLANNING_SECTIONS).filter((k) => !reachable.has(k));
    expect(orphans).toEqual([]);
  });

  it("names no section that does not exist", () => {
    const known = new Set(Object.keys(PLANNING_SECTIONS));
    const unknown = Object.values(PLANNING_BEAT_SECTIONS).flat().filter((k) => !known.has(k));
    expect([...new Set(unknown)]).toEqual([]);
  });

  it("has an entry for every beat the ladder can resolve to", () => {
    const missing = Object.values(BEATS).filter((b) => !(b in PLANNING_BEAT_SECTIONS));
    expect(missing).toEqual([]);
  });
});

/**
 * ⚠️ A RULE WHOSE VIOLATION IS A TRUST FAILURE DOES NOT GET DROPPED TO SAVE TOKENS.
 * Whatever the beat, Blot must never state a dollar figure it made up.
 */
describe("what ships on every beat", () => {
  const everyBeat = Object.values(BEATS);

  it("never lets the invented-number rule fall out", () => {
    for (const beat of everyBeat) {
      expect(buildPlanningBlock(beat)).toMatch(/NEVER GENERATE A BUDGET, CPA, OR FLOOR NUMBER YOURSELF/);
    }
  });

  it("keeps the header that says when the manual applies at all", () => {
    for (const beat of everyBeat) {
      expect(buildPlanningBlock(beat)).toMatch(/THIS BLOCK IS FOR WHEN A CAMPAIGN IS THE JOB/);
    }
  });
});

/**
 * The point of the exercise. campaignBeat.js's own header says the manual is ~7,000
 * tokens of which roughly twenty lines apply, and that the small tail block wins only
 * because it is last.
 */
describe("the manual actually got smaller", () => {
  it("ships a fraction of it on a picture turn", () => {
    expect(buildPlanningBlock(BEATS.PICTURES).length).toBeLessThan(PLANNING_BLOCK.length * 0.35);
  });

  it("ships nothing but the frame when managing a live campaign", () => {
    expect(buildPlanningBlock(BEATS.MANAGING).length).toBeLessThan(PLANNING_BLOCK.length * 0.2);
  });

  it("keeps the budget beat heavy, because that is where the manual earns its length", () => {
    const budget = buildPlanningBlock(BEATS.BUDGET);
    expect(budget).toMatch(/BUDGET — ADVISOR, NOT ORDER-TAKER/);
    expect(budget).toMatch(/BUDGET SHAPE/);
    expect(budget).toMatch(/DURATION/);
  });

  /** An unknown beat is no worse off than before the split. */
  it("falls back to the whole manual when the beat is unknown", () => {
    expect(buildPlanningBlock(null)).toBe(PLANNING_BLOCK);
    expect(buildPlanningBlock("not_a_beat")).toBe(PLANNING_BLOCK);
  });
});

/**
 * ⚠️ THE GOAL BEAT PRICES NOTHING. Recommending a budget before the owner has named one
 * is the behaviour the owner asked to remove, and the surest way to reintroduce it is to
 * leave the budget manual in front of the model on the turn it decides the objective.
 */
describe("the beats that must not reach for money", () => {
  it("hands the goal beat no budget manual", () => {
    const goal = buildPlanningBlock(BEATS.GOAL);
    expect(goal).toMatch(/OBJECTIVE — every Meta objective is buildable/);
    expect(goal).not.toMatch(/BUDGET — ADVISOR, NOT ORDER-TAKER/);
    expect(goal).not.toMatch(/BUDGET SHAPE/);
  });

  it("hands the pictures beat no budget or geo manual", () => {
    const pictures = buildPlanningBlock(BEATS.PICTURES);
    expect(pictures).toMatch(/A PERSON IN THE PICTURE/);
    expect(pictures).not.toMatch(/BUDGET — ADVISOR/);
    expect(pictures).not.toMatch(/GEO — YOU decide/);
  });

  it("still tells the angles beat that an angle is not an offer", () => {
    expect(buildPlanningBlock(BEATS.ANGLES)).toMatch(/AN ANGLE IS NOT AN OFFER/);
  });
});
