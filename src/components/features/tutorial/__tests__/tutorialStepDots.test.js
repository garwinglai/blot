import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TutorialStepDots from "../TutorialStepDots";
import { TUTORIAL_STEP_IDS } from "@/lib/tutorial/tutorialSteps";

/**
 * The progress row in the tutorial title pill.
 *
 * A render test with no test-renderer dependency: `react-dom/server` ships
 * with React and static markup is enough to count dots. Same approach as
 * inputLabelAssociation.test.js.
 *
 * Renders outside the provider on purpose: `useTutorial` falls back to a
 * default with `stepId: null`, which is also the real state once every step
 * is behind the owner, so this doubles as the completed-row case. The
 * arithmetic for every other position is pinned in tutorialSteps.test.js.
 */
const html = () => renderToStaticMarkup(createElement(TutorialStepDots));

describe("the tutorial step dots", () => {
  it("draws one dot per step in the walkthrough", () => {
    const dots = html().match(/rounded-full/g) || [];
    expect(dots).toHaveLength(TUTORIAL_STEP_IDS.length);
  });

  /** The count is spoken, not drawn: the pill is a live region, and dots alone announce as nothing. */
  it("says where the owner is, for anyone not looking at it", () => {
    expect(html()).toContain(`of ${TUTORIAL_STEP_IDS.length}`);
  });

  /**
   * The row reads as full when there is no current step, the state between
   * the last step ticking and the gate coming off. Reading a null step as
   * "position zero" would empty the whole row at the one moment it should
   * be complete.
   */
  it("fills every dot once no step is left", () => {
    const markup = html();
    expect(markup.match(/bg-plum(?!\/)/g) || []).toHaveLength(TUTORIAL_STEP_IDS.length);
    expect(markup).not.toContain("bg-slate/25");
  });
});
