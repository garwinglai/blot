"use client";

import { useTutorial } from "@/contexts/TutorialContext";

/**
 * The ring that says "go here next".
 *
 * ⚠️ ONLY THE CURRENT STEP GLOWS, AND THAT IS ENFORCED HERE RATHER THAN TRUSTED
 * TO CALLERS. `highlight` is the set of features belonging to the step the owner
 * is on, so any number of surfaces can mount this and only that step's paint. A
 * rail with four glowing rows says exactly as much as a rail with none.
 *
 * ⚠️ A SET, NOT ONE ID, BECAUSE A STEP CAN SPAN TWO PANELS. Creatives is three
 * rows over `assets` and `research`; matching a single id lit two of them and
 * left the third looking unavailable. See highlightFeatures.
 *
 * Absolutely positioned and `border-radius: inherit`, so it takes the shape of
 * whatever relative box it is dropped into and needs no size passed to it.
 */
export default function TutorialGlow({ feature }) {
  const { active, highlight } = useTutorial();
  if (!active || !feature || !highlight?.has(feature)) return null;
  return <span className="tutorial-glow-ring" aria-hidden="true" />;
}
