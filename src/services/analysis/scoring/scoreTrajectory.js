/**
 * Signal 3: Trajectory — 7-day rolling avg vs prior 7-day.
 * Improving: > +5%. Declining: > -5%. Flat: within +/-5%.
 * Requires at least 14 data points.
 */

export function scoreTrajectory(dailyMetrics) {
  if (!dailyMetrics || dailyMetrics.length < 14) {
    return { signal: "trajectory", status: "insufficient_data", changePct: null };
  }

  const recent7 = dailyMetrics.slice(-7);
  const prior7 = dailyMetrics.slice(-14, -7);

  const recentAvg = avgRoas(recent7);
  const priorAvg = avgRoas(prior7);

  if (priorAvg === 0) {
    return { signal: "trajectory", status: "insufficient_data", changePct: null, recentAvg, priorAvg };
  }

  const changePct = ((recentAvg - priorAvg) / priorAvg) * 100;
  let status;
  if (changePct > 5) status = "improving";
  else if (changePct < -5) status = "declining";
  else status = "flat";

  return { signal: "trajectory", status, changePct, recentAvg, priorAvg };
}

function avgRoas(rows) {
  if (!rows.length) return 0;
  return rows.reduce((s, r) => s + (r.roas || 0), 0) / rows.length;
}
