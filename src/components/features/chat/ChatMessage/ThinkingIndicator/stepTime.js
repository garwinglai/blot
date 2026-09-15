/**
 * How long a finished step took, as the checklist shows it.
 *
 * Work under a second says so. Rounding it up to "1s" put the same time on every quick
 * read, which read as invented next to a clock that really had run for 11s.
 */
export function formatStepTime(ms) {
  if (!(ms >= 0)) return null;
  // Whole seconds rounded down, the same as the header's clock, so a step never reads longer than the turn.
  return ms < 1000 ? "<1s" : `${Math.floor(ms / 1000)}s`;
}
