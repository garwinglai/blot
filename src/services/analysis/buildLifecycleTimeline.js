/**
 * Reconstruct a campaign's lifecycle timeline from daily metrics.
 * Groups consecutive spending days into "runs" and gaps into "pauses."
 * Gives the AI the full start/stop history to reason about.
 *
 * A gap of 2+ days with zero spend = a new run boundary.
 * (1-day gaps are normal — Meta may skip a day on low budgets.)
 */

import { formatDate } from "@/lib/utils/dateFormat";

const GAP_THRESHOLD_DAYS = 2; // 2+ days of no spend = pause boundary
const LEARNING_RESET_DAYS = 7; // Pauses >7 days likely reset learning

/**
 * Build lifecycle timeline from daily metric rows.
 *
 * @param {object[]} dailyRows - Rows from campaign_metrics_daily, sorted by date ascending
 * @param {string|null} campaignStartDate - Campaign creation date (ISO string)
 * @returns {{ runs: object[], pauses: object[], summary: string }|null}
 */
export function buildLifecycleTimeline(dailyRows, campaignStartDate = null, timeZone = null) {
  if (!dailyRows?.length) return null;

  const sorted = [...dailyRows]
    .filter(r => r.spend_cents > 0)
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  if (!sorted.length) return null;

  const runs = [];
  let currentRun = null;

  for (const row of sorted) {
    const rowDate = new Date(row.date);

    if (!currentRun) {
      currentRun = newRun(row, rowDate);
      continue;
    }

    const lastDate = new Date(currentRun.endDate);
    const gapDays = Math.floor((rowDate - lastDate) / 86400000);

    if (gapDays <= GAP_THRESHOLD_DAYS) {
      // Continue current run
      addToRun(currentRun, row, rowDate);
    } else {
      // End current run, start new one
      finalizeRun(currentRun);
      runs.push(currentRun);
      currentRun = newRun(row, rowDate);
    }
  }

  // Finalize last run
  if (currentRun) {
    finalizeRun(currentRun);
    runs.push(currentRun);
  }

  // Only return timeline if there's a complex history (>1 run)
  if (runs.length <= 1) return null;

  // Build pauses between runs
  const pauses = [];
  for (let i = 0; i < runs.length - 1; i++) {
    const pauseStart = new Date(runs[i].endDate);
    const pauseEnd = new Date(runs[i + 1].startDate);
    const durationDays = Math.floor((pauseEnd - pauseStart) / 86400000);
    pauses.push({
      afterRun: i + 1,
      durationDays,
      learningReset: durationDays >= LEARNING_RESET_DAYS,
    });
  }

  const summary = buildSummary(runs, pauses, campaignStartDate, timeZone);

  return { runs, pauses, summary };
}

function newRun(row, date) {
  return {
    startDate: row.date,
    endDate: row.date,
    days: 1,
    spendCents: row.spend_cents || 0,
    impressions: row.impressions || 0,
    clicks: row.clicks || 0,
    conversions: row.conversions || 0,
    conversionValueCents: row.conversion_value_cents || 0,
  };
}

function addToRun(run, row, date) {
  run.endDate = row.date;
  run.days++;
  run.spendCents += row.spend_cents || 0;
  run.impressions += row.impressions || 0;
  run.clicks += row.clicks || 0;
  run.conversions += row.conversions || 0;
  run.conversionValueCents += row.conversion_value_cents || 0;
}

function finalizeRun(run) {
  run.cpa = run.conversions > 0 ? Math.round(run.spendCents / run.conversions) : null;
  run.roas = run.spendCents > 0 && run.conversionValueCents > 0
    ? parseFloat((run.conversionValueCents / run.spendCents).toFixed(2))
    : null;
  run.ctr = run.impressions > 0
    ? parseFloat(((run.clicks / run.impressions) * 100).toFixed(2))
    : null;
  run.hadEnoughForLearning = run.days >= 7 && run.conversions >= 10;
}

function buildSummary(runs, pauses, campaignStartDate, timeZone = null) {
  const fmt = (cents) => `$${(cents / 100).toFixed(0)}`;
  const fmtDate = (d) => formatDate(d, timeZone);
  const currentRun = runs[runs.length - 1];
  const totalRuns = runs.length;
  const longestPause = pauses.length ? Math.max(...pauses.map(p => p.durationDays)) : 0;
  const learningResets = pauses.filter(p => p.learningReset).length;

  let s = `Campaign has been started ${totalRuns} times.`;
  if (learningResets > 0) {
    s += ` ${learningResets} pause(s) were long enough to reset Meta's learning phase (7+ days).`;
  }

  s += "\n";
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    const label = i === runs.length - 1 ? "Current run" : `Run ${i + 1}`;
    s += `\n${label}: ${fmtDate(r.startDate)}-${fmtDate(r.endDate)} (${r.days} days)`;
    s += ` | ${fmt(r.spendCents)} spent | ${r.conversions} conv`;
    if (r.cpa) s += ` | ${fmt(r.cpa)} CPA`;
    if (r.roas) s += ` | ${r.roas}x ROAS`;
    if (!r.hadEnoughForLearning && r.days < 7) s += " | Too short for learning";

    if (i < pauses.length) {
      const p = pauses[i];
      s += `\n  → Paused ${p.durationDays} days${p.learningReset ? " (learning phase RESET)" : ""}`;
    }
  }

  // Guidance for the AI based on the pattern
  s += "\n\nGuidance:";

  // Stop-start pattern detection
  const shortRuns = runs.filter(r => r.days < 7);
  if (shortRuns.length >= 2) {
    s += "\n- Stop-start pattern detected. Multiple runs shorter than 7 days — Meta never had enough data to optimize. The stop-start pattern itself is hurting performance.";
  }

  // Stale data detection
  if (pauses.some(p => p.learningReset) && runs.length > 1) {
    const staleRuns = runs.slice(0, -1);
    const currentR = runs[runs.length - 1];
    s += `\n- Data from runs before a 7+ day pause is stale. Evaluate current run (${currentR.days} days, ${fmt(currentR.spendCents)}, ${currentR.conversions} conv) independently.`;
    const staleConv = staleRuns.reduce((sum, r) => sum + r.conversions, 0);
    if (staleConv > 5) {
      s += " Previous runs showed some signal — consider whether the same audience/creative approach applies.";
    }
  }

  // Current run assessment
  const cr = runs[runs.length - 1];
  if (cr.days < 7) {
    s += `\n- Current run is only ${cr.days} days — still in learning territory. Wait before judging.`;
  } else if (cr.conversions < 10) {
    s += `\n- Current run has ${cr.conversions} conversions — limited data. Directional only, not conclusive.`;
  }

  return s;
}
