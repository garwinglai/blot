"use client";

import AdLoadingPane from "./CreativeStagedView/AdLoadingPane";

/**
 * The few seconds after the build starts and before any ad row exists. The same Blot loading
 * screen an unfinished ad shows, with no counts (owner call 2026-09-29): the pill's checklist
 * is where progress lives.
 */
export default function CreativeGeneratingState() {
  return <AdLoadingPane title="Blot is making your ads" />;
}
