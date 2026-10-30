/**
 * How long a build usually takes, as a range in whole minutes, and the elapsed clock.
 *
 * The build makes 3 ads at a time (DEFAULT_CONCURRENCY in buildCohortCreatives), so time
 * grows with rounds of 3, not with ads. Fitted to real builds, 30 days to 2026-10-02, start
 * to last ad landing: 1-3 ads ran a median of 2 min and 4 at the 80th percentile, 4-6 ran 3
 * and 4.5, 8 ran 4 and 5. Rounds + 1 to rounds + 3 covers that.
 */
const PER_ROUND = 3;

export function expectedMinutes(total) {
  if (!total || total < 1) return null;
  const rounds = Math.ceil(total / PER_ROUND);
  return { low: rounds + 1, high: rounds + 3 };
}

/**
 * How many ads THIS build makes, which is what the time depends on.
 *
 * ⚠️ NOT THE DRAFT'S TOTAL (dogfood 2026-10-30). Two ads built into an 8-ad draft said "Usually 5
 * to 7 min", the range for 10. The build records what it owes when it starts (startGeneration:
 * total minus the ads already complete); with no record, what is still not done. Pure.
 */
export function adsInBuild(progress, { done = 0, total = 0 } = {}) {
  const t = Number(progress?.total);
  const c = Number(progress?.completed);
  if (Number.isFinite(t) && t > 0) return Math.max(0, t - (Number.isFinite(c) ? c : 0));
  return Math.max(0, total - done);
}

/** "1:05", or "1:02:05" past an hour. */
export function formatElapsed(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** The line under the count. Past the top of the range it says so instead of a stale promise. */
export function etaLine(total, elapsedSeconds) {
  const range = expectedMinutes(total);
  if (!range) return null;
  if (elapsedSeconds > range.high * 60) return "Taking longer than usual";
  return `Usually ${range.low} to ${range.high} min`;
}
