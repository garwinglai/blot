"use client";

import { useTutorial } from "@/contexts/TutorialContext";

/**
 * The ring that says "go here next".
 *
 * Only the current step glows, enforced here rather than trusted to
 * callers: `highlight` is the set of features belonging to the step the
 * owner is on, so any number of surfaces can mount this and only that
 * step's paint.
 *
 * A set, not one id, because a step can span two panels: Creatives is three
 * rows over `assets` and `research`. See highlightFeatures.
 *
 * Absolutely positioned and `border-radius: inherit`, so it takes the shape
 * of whatever relative box it is dropped into and needs no size passed to it.
 */
export default function TutorialGlow({ feature }) {
  const { active, highlight } = useTutorial();
  if (!active || !feature || !highlight?.has(feature)) return null;
  return <span className="tutorial-glow-ring" aria-hidden="true" />;
}
