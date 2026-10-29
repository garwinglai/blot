/**
 * How long an analysis usually takes, as a range in whole minutes, for the line under the clock.
 *
 * Measured 2026-10-28 on the synthetic campaign: the read itself (Opus, medium effort) ran
 * 108-115s, and a fresh landing-page read added about 90s, with every page read side by side.
 * A page read in the last week is reused in seconds, which is the usual case. Past the top of
 * the range the line says so rather than keep a stale promise.
 */
export const ANALYSIS_MINUTES = {
  reused: { low: 2, high: 3 },
  fresh: { low: 3, high: 4 },
};

export function analysisEtaLine(elapsedSeconds, { freshPages = false } = {}) {
  const range = freshPages ? ANALYSIS_MINUTES.fresh : ANALYSIS_MINUTES.reused;
  if (elapsedSeconds > range.high * 60) return "Taking longer than usual";
  return `Usually ${range.low} to ${range.high} min`;
}
