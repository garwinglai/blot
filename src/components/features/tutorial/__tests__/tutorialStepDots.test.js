import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TutorialStepDots from "../TutorialStepDots";
import { TUTORIAL_STEP_IDS } from "@/lib/tutorial/tutorialSteps";

/**
 * The progress row in the tutorial title pill.
 *
 * ⚠️ A RENDER TEST WITH NO TEST-RENDERER DEPENDENCY. There is no jsdom and no
 * @testing-library here, and CLAUDE.md bars new libraries, but `react-dom/server`
 * ships with React and static markup is enough to count dots. Same approach as
 * inputLabelAssociation.test.js.
 *
 * ⚠️ IT RENDERS OUTSIDE THE PROVIDER ON PURPOSE. `useTutorial` falls back to a
 * default with `stepId: null`, which is also the real state once every step is
 * behind the owner, so this doubles as the completed-row case. The arithmetic for
 * every other position is pinned on `filledStepCount` in tutorialSteps.test.js,
 * where it can be tested without a render at all.
 */
const html = () => renderToStaticMarkup(createElement(TutorialStepDots));

describe("the tutorial step dots", () => {
  it("draws one dot per step in the walkthrough", () => {
    const dots = html().match(/rounded-full/g) || [];
    expect(dots).toHaveLength(TUTORIAL_STEP_IDS.length);
  });

  /**
   * ⚠️ THE COUNT IS SPOKEN, NOT DRAWN. The pill is a live region, so this label
   * is the whole of what a screen reader gets from the row. Dots with no label
   * would announce as nothing at all.
   */
  it("says where the owner is, for anyone not looking at it", () => {
    expect(html()).toContain(`of ${TUTORIAL_STEP_IDS.length}`);
  });

  /**
   * ⚠️ THE ROW READS AS FULL WHEN THERE IS NO CURRENT STEP, WHICH IS THE STATE
   * BETWEEN THE LAST STEP TICKING AND THE GATE COMING OFF. Reading a null step as
   * "position zero" would empty the whole row at the one moment it should be
   * complete, so the failure to guard against would be silent and well timed.
   */
  it("fills every dot once no step is left", () => {
    const markup = html();
    expect(markup.match(/bg-plum(?!\/)/g) || []).toHaveLength(TUTORIAL_STEP_IDS.length);
    expect(markup).not.toContain("bg-slate/25");
  });
});
