"use client";

import AuditVisual from "./visuals/AuditVisual";
import VoiceVisual from "./visuals/VoiceVisual";
import CurrentVisual from "./visuals/CurrentVisual";
import ImprovesVisual from "./visuals/ImprovesVisual";

/**
 * The right-hand column's picture, one per option.
 *
 * ⚠️ THIS IS A REGISTRY, NOT A FILE OF SPECS. It used to hold all four visuals
 * as data — a caption and four key/value rows each — rendered through one shared
 * table component. That was the right shape while every visual WAS a table, and
 * it stopped being right the moment they became four different KINDS of picture:
 * a photograph, a brand board, a structure diagram, a chart. One component per
 * visual, each with its own reasoning next to its own markup.
 *
 * ⚠️ FOUR DIFFERENT KINDS IS THE POINT, NOT AN ACCIDENT OF HISTORY. Three of
 * these were once the same object — a small list on the left, a paragraph on the
 * right — and repeating one layout four times made the band read as a single
 * wordy template rather than as four pieces of evidence. If a fifth row is ever
 * added, it needs a picture nothing else here is already using.
 *
 * The shared frame lives in visuals/VisualChrome.jsx, which is also where the
 * two rules every one of these has to obey are written down: diagrams rather
 * than screenshots, and no number that could be read as a result.
 */
const VISUALS = {
  audit: AuditVisual,
  voice: VoiceVisual,
  current: CurrentVisual,
  improves: ImprovesVisual,
};

export default function AgencyLevelVisual({ visual }) {
  const Visual = VISUALS[visual];
  return Visual ? <Visual /> : null;
}
