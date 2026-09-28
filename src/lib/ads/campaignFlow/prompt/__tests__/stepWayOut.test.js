/**
 * The way out a step has to offer, guaranteed rather than requested.
 *
 * ⚠️⚠️ THE OFFER STEP ASKED FOR ITS TAB AND SOMETIMES DID NOT GET IT. The scenario harness
 * graded "reply without the tab it needed: turn 2 (offer)" on every run of 2026-09-25 — the
 * step put its question up with no button under it.
 *
 * What that costs is not cosmetic. The tab IS the answer for the common case: most campaigns
 * run no offer. Without it the owner types the words instead, and a typed answer is read by
 * a model where a tap is matched exactly — which is how "Continue without an offer" reached
 * a research step that had asked nothing yet and waved two gaps through.
 */
import { describe, it, expect } from "vitest";
import { stepWayOut, offersWayOut, withStepWayOut, sayTab } from "../stepWayOut";
import { PHASES } from "../../phase";
import { NO_OFFER_TEXT } from "../../offer/offerRecord";
import { CONTINUE_WITHOUT_TEXT } from "../../research/researchRecord";
import { BLOT_PICKS_TEXT } from "../../angles/anglePickRecord";
import { BLOT_PICKS_CONCEPTS_TEXT } from "../../concepts/conceptsRecord";
import { GENERATE_ALL_TEXT } from "../../images/imagesRecord";

describe("which way out a step offers", () => {
  it("names one for each step that has one", () => {
    expect(stepWayOut(PHASES.OFFER)).toBe(NO_OFFER_TEXT);
    expect(stepWayOut(PHASES.GAPS)).toBe(CONTINUE_WITHOUT_TEXT);
  });

  /**
   * The choice steps assemble their tab into the message they put up; this keeps it under
   * the replies in between, so a question answered mid-step never strands the owner.
   */
  it("keeps each choice step's one-tap answer", () => {
    expect(stepWayOut(PHASES.ANGLE_PICK)).toBe(BLOT_PICKS_TEXT);
    expect(stepWayOut(PHASES.CONCEPTS)).toBe(BLOT_PICKS_CONCEPTS_TEXT);
    expect(stepWayOut(PHASES.IMAGES)).toBe(GENERATE_ALL_TEXT);
  });

  it("has none for a step with no one-tap answer", () => {
    expect(stepWayOut(PHASES.BUILD)).toBe(null);
    expect(stepWayOut(null)).toBe(null);
  });
});

describe("appending it", () => {
  const asked = "**Is there an offer running with this campaign?**\n\nAn offer costs you margin.";

  it("adds the tab to a message that forgot it", () => {
    const out = withStepWayOut(asked, PHASES.OFFER);
    expect(out).toContain(sayTab(NO_OFFER_TEXT));
    expect(out.startsWith(asked)).toBe(true);
  });

  it("leaves a message that already offered it alone", () => {
    const already = `${asked}\n\n${sayTab(NO_OFFER_TEXT)}`;
    expect(withStepWayOut(already, PHASES.OFFER)).toBe(already);
  });

  /**
   * ⚠️ MATCHED ON THE DECODED TEXT. A tab written with "+" for spaces, or cased differently,
   * has still been offered — appending a second would show the same button twice.
   */
  it("recognises the same tab however it was encoded", () => {
    expect(offersWayOut(`[x](/action/say?text=No+offer+running)`, NO_OFFER_TEXT)).toBe(true);
    expect(offersWayOut(`[x](/action/say?text=no%20offer%20running)`, NO_OFFER_TEXT)).toBe(true);
    expect(offersWayOut(`[x](/action/say?text=Something%20else)`, NO_OFFER_TEXT)).toBe(false);
  });

  /**
   * ⚠️ AN EMPTY MESSAGE IS LEFT ALONE. A turn that produced no text failed for another
   * reason, and a lone button under nothing is the only thing the owner would see.
   */
  it("never turns an empty turn into a bare button", () => {
    expect(withStepWayOut("", PHASES.OFFER)).toBe("");
    expect(withStepWayOut("   ", PHASES.OFFER)).toBe("   ");
    expect(withStepWayOut(null, PHASES.OFFER)).toBe(null);
  });

  it("does not touch a step that has no way out", () => {
    expect(withStepWayOut(asked, PHASES.BUILD)).toBe(asked);
  });

  // An assembled message already carries its tab, so a second is never added.
  it("leaves an assembled message's own tab alone", () => {
    const doc = `Pick by number.\n\n${sayTab(BLOT_PICKS_CONCEPTS_TEXT)}`;
    expect(withStepWayOut(doc, PHASES.CONCEPTS)).toBe(doc);
  });
});

/**
 * ⚠️ ONE DEFINITION, USED TO ASK AND TO ENFORCE. A guard reading a different constant than
 * the brief prints would append a SECOND tab beside a perfectly good one.
 */
describe("the brief and the guard agree", () => {
  it("accepts the exact tab the offer brief tells the model to print", async () => {
    const { renderPhaseBrief } = await import("../phaseBrief");
    const brief = renderPhaseBrief(PHASES.OFFER, { research: null });
    expect(brief).toContain(sayTab(NO_OFFER_TEXT));
    expect(offersWayOut(brief, NO_OFFER_TEXT)).toBe(true);
  });
});
