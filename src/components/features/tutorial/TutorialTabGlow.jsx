"use client";

import { useTutorial } from "@/contexts/TutorialContext";

/**
 * The ring that says "click this tab next", inside a panel.
 *
 * Keyed on the task id, not the feature id like TutorialGlow, because My
 * creatives and Ad templates are both the `assets` feature.
 *
 * Lights one tab at a time, the first unfinished one, and only while a step with
 * id "creatives" is current. The walkthrough has no such step today, so this
 * renders nothing.
 */

/**
 * The Creatives tab ids, in walkthrough order. Prefixed with `creatives_` to make
 * the done keys.
 */
const CREATIVES_ORDER = ["mine", "templates", "competitors"];

export default function TutorialTabGlow({ tab }) {
  const { active, stepId, progress } = useTutorial();
  if (!active || stepId !== "creatives") return null;

  const next = CREATIVES_ORDER.find((id) => !progress?.done?.[`creatives_${id}`]);
  if (!next || next !== tab) return null;

  return <span className="tutorial-glow-ring" aria-hidden="true" />;
}
