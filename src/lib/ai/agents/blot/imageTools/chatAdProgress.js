/**
 * The checklist the owner watches while a chat ad is made: two rows for one ad (writing, then
 * drawing), one row per ad for a set, since the set is written in one call and drawn side by side.
 */
import { startImageProgress, claimBatchRow } from "./imageProgress";

export function chatAdProgress(context, count) {
  if (count < 2) {
    const p = startImageProgress(context, ["Writing your ad", "Drawing your ad"]);
    return {
      next: p.next,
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
