/**
 * The checklist the owner watches while a chat ad is made: two rows for one ad (writing, then
 * drawing), one row per ad for a set, since the set is written in one call and drawn side by side.
 */
import { startImageProgress, claimBatchRow } from "./imageProgress";

// written: the ad was already written (a picked idea), so the list is only the drawing. A "Writing"
// row there ticked in under a second for work that had happened a turn earlier (2026-10-10).
export function chatAdProgress(context, count, { written = false } = {}) {
  if (count < 2) {
    const p = startImageProgress(context, written ? ["Drawing your ad"] : ["Writing your ad", "Drawing your ad"]);
    return {
      next: written ? () => {} : p.next,
      finish: p.finish,
      fail: p.clear,
      settle: (ads) => (ads.some((a) => a.entry) ? p.finish() : p.clear()),
    };
  }
  const rows = Array.from({ length: count }, () => claimBatchRow(context, count)).filter(Boolean);
  rows.forEach((r) => r.start());
  return {
    next: () => {},
    finish: () => rows.forEach((r) => r.done()),
    fail: () => rows.forEach((r) => r.fail()),
    settle: (ads) => rows.forEach((r, i) => (ads[i]?.entry ? r.done() : r.fail())),
  };
}
