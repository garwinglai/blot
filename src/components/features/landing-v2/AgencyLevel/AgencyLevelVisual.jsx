"use client";

import AuditVisual from "./visuals/AuditVisual";
import VoiceVisual from "./visuals/VoiceVisual";
import CurrentVisual from "./visuals/CurrentVisual";
import ImprovesVisual from "./visuals/ImprovesVisual";

/**
 * The right-hand column's picture, one per option: a photograph, a brand
 * board, a structure diagram, a chart. Each is its own component, deliberately
 * a different kind of picture, so the band reads as four pieces of evidence
 * rather than one template repeated four times. A fifth entry needs a picture
 * nothing else here is already using.
 *
 * The shared frame lives in visuals/VisualChrome.jsx, which also states the
 * two rules every visual obeys: diagrams rather than screenshots, and no
 * number that could be read as a result.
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
