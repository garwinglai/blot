"use client";

import AuditVisual from "./visuals/AuditVisual";
import VoiceVisual from "./visuals/VoiceVisual";
import CurrentVisual from "./visuals/CurrentVisual";
import ImprovesVisual from "./visuals/ImprovesVisual";

/**
 * The right-hand column's picture, one per option.
 *
 * ⚠️ THIS IS A REGISTRY NOW, NOT A FILE OF SPECS. It used to hold all four
 * visuals as data — a caption and four key/value rows each — rendered through
 * one shared table component. That was the right shape while every visual WAS a
 * table; it stopped being right the moment they became four different objects: a
 * page wireframe with findings, a tab rail, a playbook grid, a conversation. One
 * component per visual, each with its own reasoning next to its own markup.
 *
 * The shared frame, the row table and the small primitives live in
 * visuals/VisualChrome.jsx, which is also where the two rules every one of these
 * has to obey are written down: diagrams rather than screenshots, and no number
 * that could be read as a result.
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
