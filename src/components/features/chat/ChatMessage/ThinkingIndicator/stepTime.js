/**
 * How long a finished step took, as the checklist shows it.
 *
 * Work under a second says so. Rounding it up to "1s" put the same time on every quick
 * read, which read as invented next to a clock that really had run for 11s.
 */
export function formatStepTime(ms) {
  if (!(ms >= 0)) return null;
  return ms < 1000 ? "<1s" : `${Math.round(ms / 1000)}s`;
}
