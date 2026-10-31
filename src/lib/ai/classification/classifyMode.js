/**
 * The mode a button's intent stands for. Pure.
 *
 * ⚠️ THE CLASSIFIER IS GONE (step 5 of the one-agent simplification, 2026-10-31). A model call used
 * to guess plan / analyze / converse before every turn, about a second before the first word, and
 * was the only door from typed words into a campaign build. Blot reads the message itself now and
 * starts a campaign with campaign_setup start; runBlot derives the mode from what is on screen.
 * A tutorial or panel button that IS the intent still says so here, with no guess involved.
 */
import { MODES } from "./modeConstants";

const MODE_FOR_INTENT = { campaign: MODES.PLAN, creative: MODES.CONVERSE };

export function classificationForIntent(intent) {
  const mode = MODE_FOR_INTENT[intent];
  return mode ? { mode } : null;
}
