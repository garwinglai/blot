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

  /**
   * The brief carries both manuals ONCE A NUMBER EXISTS, because that is the only turn
   * where the objective and the money are both open and both need pricing.
   */
  it("keeps the pricing brief heavy, because that is where the manual earns its length", () => {
    const brief = buildPlanningBlock(BEATS.BRIEF, { budgetNamed: true });
    expect(brief).toMatch(/BUDGET — ADVISOR, NOT ORDER-TAKER/);
    expect(brief).toMatch(/BUDGET SHAPE/);
    expect(brief).toMatch(/DURATION/);
    expect(brief).toMatch(/OBJECTIVE — every Meta objective is buildable/);
  });

  /**
   * ## ⚠️ THE ASKING TURN SHIPS NO MONEY MANUAL AT ALL
   *
   * Live 2026-09-12 the owner said "go ahead and build it" and Blot replied "let me pull
   * the product economics... before I size the budget", then priced a $59 subscription
   * without asking anything. Every section it reached for told it to: `grounding` says
   * ground every number with tools, `budget` says recommend a specific budget,
   * `objective` says decide it and never ask. Three imperatives against one tail block.
   */
  it("hands the asking turn no manual that tells it to price or decide", () => {
    const ask = buildPlanningBlock(BEATS.BRIEF, { budgetNamed: false });
    expect(ask).not.toMatch(/BUDGET — ADVISOR, NOT ORDER-TAKER/);
    expect(ask).not.toMatch(/BUDGET SHAPE/);
    expect(ask).not.toMatch(/GROUND EVERY NUMBER/);
    expect(ask).not.toMatch(/OBJECTIVE — every Meta objective is buildable/);
    expect(ask).not.toMatch(/DURATION/);
  });

  it("makes the asking turn far lighter than the pricing one", () => {
    expect(buildPlanningBlock(BEATS.BRIEF, { budgetNamed: false }).length)
      .toBeLessThan(buildPlanningBlock(BEATS.BRIEF, { budgetNamed: true }).length * 0.5);
  });

  /** ⚠️ THE SAFE DEFAULT IS ASKING. A caller that does not know must not invent a number. */
  it("defaults the brief to the asking manual", () => {
    expect(buildPlanningBlock(BEATS.BRIEF))
      .toBe(buildPlanningBlock(BEATS.BRIEF, { budgetNamed: false }));
  });

  /** An unknown beat is no worse off than before the split. */
  it("falls back to the whole manual when the beat is unknown", () => {
    expect(buildPlanningBlock(null)).toBe(PLANNING_BLOCK);
    expect(buildPlanningBlock("not_a_beat")).toBe(PLANNING_BLOCK);
  });
});

/**
 * ⚠️ THE BEATS AFTER THE MONEY MUST NOT REOPEN IT. Once the brief is agreed, a rung that
 * still carries the budget advisor will re-argue a number the owner already named — which
 * is what made the old ladder ask about spending on four consecutive turns.
 */
describe("the beats that must not reach for money", () => {
  it("hands the buyer beat nothing about money or placement", () => {
    const icp = buildPlanningBlock(BEATS.ICP);
    expect(icp).toMatch(/SAVE MISSING PRODUCT DATA/);
    expect(icp).not.toMatch(/BUDGET — ADVISOR, NOT ORDER-TAKER/);
    expect(icp).not.toMatch(/BUDGET SHAPE/);
    expect(icp).not.toMatch(/GEO — YOU decide/);
  });

  it("hands the funnel beat no budget advisor to re-argue with", () => {
    const awareness = buildPlanningBlock(BEATS.AWARENESS);
    expect(awareness).not.toMatch(/BUDGET — ADVISOR, NOT ORDER-TAKER/);
    expect(awareness).not.toMatch(/BUDGET SHAPE/);
  });

  it("hands the pictures beat no budget or geo manual", () => {
    const pictures = buildPlanningBlock(BEATS.PICTURES);
    expect(pictures).toMatch(/A PERSON IN THE PICTURE/);
    expect(pictures).not.toMatch(/BUDGET — ADVISOR/);
    expect(pictures).not.toMatch(/GEO — YOU decide/);
  });

  /** The pixel belongs to the audit. Shipping it at the brief is how two questions became four. */
  it("keeps the pixel manual off the brief and on the audit", () => {
    expect(buildPlanningBlock(BEATS.BRIEF)).not.toMatch(/WHAT THEIR PIXEL MEASURES/);
    expect(buildPlanningBlock(BEATS.AUDIT)).toMatch(/WHAT THEIR PIXEL MEASURES/);
  });

  it("still tells the angles beat that an angle is not an offer", () => {
    expect(buildPlanningBlock(BEATS.ANGLES)).toMatch(/AN ANGLE IS NOT AN OFFER/);
  });
});

/**
 * ## ⚠️ ASKING FOR A PRODUCT THAT IS ALREADY ANCHORED
 *
 * The product-picker section tells Blot how to ask the owner to type `@`. That is useful
 * when nothing is in scope and an instruction to ask for something it already has when
 * one is. Live 2026-09-12 the owner opened with "Create a campaign for @Blot", answered
 * the budget question, and was then told "Type `@` to pick the product from your
 * catalog". Their note: "seems to have lost track of the product i mentioned and asked me
 * again."
 */
describe("the product picker section", () => {
  it("ships on the beats that need it when nothing is anchored", () => {
    expect(buildPlanningBlock(BEATS.BRIEF, { hasProduct: false })).toMatch(/`@` picker is HOW they do it/);
    expect(buildPlanningBlock(BEATS.PRODUCT, { hasProduct: false })).toMatch(/`@` picker is HOW they do it/);
  });

  it("disappears the moment a product is in scope", () => {
    expect(buildPlanningBlock(BEATS.BRIEF, { hasProduct: true })).not.toMatch(/`@` picker is HOW they do it/);
    expect(buildPlanningBlock(BEATS.PRODUCT, { hasProduct: true })).not.toMatch(/`@` picker is HOW they do it/);
  });

  it("leaves every other section alone", () => {
    const withProduct = buildPlanningBlock(BEATS.BRIEF, { hasProduct: true, budgetNamed: true });
    expect(withProduct).toMatch(/OBJECTIVE — every Meta objective is buildable/);
    expect(withProduct).toMatch(/NEVER GENERATE A BUDGET, CPA, OR FLOOR NUMBER YOURSELF/);
  });

  /** The default is unchanged, so no caller is silently altered. */
  it("defaults to shipping it", () => {
    expect(buildPlanningBlock(BEATS.BRIEF)).toMatch(/`@` picker is HOW they do it/);
  });
});
