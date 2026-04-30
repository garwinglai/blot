/**
 * Since-You-Last-Checked detector — surfaces what changed since the user
 * last opened the editorial Overview tab for this campaign.
 *
 * Reads `campaign_metrics_daily` rows since `last_viewed_at` (or last 24h
 * if null), aggregates them, and compares to the prior equivalent window.
 *
 * Severity rules (research-backed where possible):
 *   - info     — within 10% of prior window, no threshold crossed
 *   - watch    — 10–25% drift OR fatigue threshold approached but not crossed
 *   - warning  — >25% drift OR fatigue threshold crossed
 *
 * Output is structured tuples consumed by the LLM synthesis layer to
 * produce Blot's voice copy. Detector is deterministic — no LLM here.
 */

import { FATIGUE_THRESHOLDS } from "@/playbooks/creativeFatiguePlaybook";

const DEFAULT_WINDOW_HOURS = 24;
const DRIFT_INFO_PCT = 10;
const DRIFT_WATCH_PCT = 25;

export async function detectSinceLastChecked({ supabase, userId, campaignId, lastViewedAt }) {
  const now = new Date();
  const windowStart = lastViewedAt
    ? new Date(lastViewedAt)
    : new Date(now.getTime() - DEFAULT_WINDOW_HOURS * 3600 * 1000);

  const windowMs = now.getTime() - windowStart.getTime();
  if (windowMs <= 0) return [];

  const priorStart = new Date(windowStart.getTime() - windowMs);

  const since = priorStart.toISOString().split("T")[0];

  const { data: rows } = await supabase
    .from("campaign_metrics_daily")
    .select("date, spend_cents, conversions, conversion_value_cents, impressions, clicks, frequency, ctr, cpm_cents, roas")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("entity_type", "campaign")
    .gte("date", since)
    .order("date", { ascending: true });

  if (!rows || rows.length === 0) return [];

  // Split rows into current vs prior window by date string compare. Days that
  // span both windows go to whichever window contains midnight UTC of that day —
  // good enough for the editorial copy ("CPM up 12% since you last checked").
  const cutoffDate = windowStart.toISOString().split("T")[0];
  const current = rows.filter((r) => r.date >= cutoffDate);
  const prior = rows.filter((r) => r.date < cutoffDate);

  if (current.length === 0) return [];

  const cur = aggregate(current);
  const pri = aggregate(prior);

  const findings = [];

  // Frequency — playbook-based threshold check (3.0 prospecting). Surface
  // both the new value and whether it crossed the safe zone, so the LLM can
  // say "frequency up to 2.4, still safe" vs "frequency hit 3.1, fatigue zone."
  if (cur.frequency != null) {
    const fatigueZone = cur.frequency >= FATIGUE_THRESHOLDS.FREQ_PROSPECTING;
    const approachingZone = cur.frequency >= FATIGUE_THRESHOLDS.FREQ_PROSPECTING - 0.5;
    findings.push({
      key: "frequency",
      label: "Frequency",
      prev_value: pri.frequency,
      current_value: cur.frequency,
      severity: fatigueZone ? "warning" : approachingZone ? "watch" : "info",
      threshold_label: fatigueZone
        ? `over fatigue threshold (${FATIGUE_THRESHOLDS.FREQ_PROSPECTING}×)`
        : approachingZone
          ? `approaching fatigue threshold (${FATIGUE_THRESHOLDS.FREQ_PROSPECTING}×)`
          : "still in safe zone",
    });
  }

  // CTR — % drift surfaces only when prior window has data
  if (cur.ctr != null && pri.ctr != null && pri.ctr > 0) {
    findings.push(driftFinding({
      key: "ctr",
      label: "CTR",
      cur: cur.ctr,
      prev: pri.ctr,
      directionGood: "up",
    }));
  }

  // CPM — climbing is bad. Use absolute % drift but flip severity direction.
  if (cur.cpm_cents != null && pri.cpm_cents != null && pri.cpm_cents > 0) {
    findings.push(driftFinding({
      key: "cpm",
      label: "CPM",
      cur: cur.cpm_cents,
      prev: pri.cpm_cents,
      directionGood: "down",
    }));
  }

  // ROAS — only meaningful when there was conversion value in both windows
  if (cur.roas != null && pri.roas != null && pri.roas > 0) {
    findings.push(driftFinding({
      key: "roas",
      label: "ROAS",
      cur: cur.roas,
      prev: pri.roas,
      directionGood: "up",
    }));
  }

  // Spend — informational only, never warning
  if (cur.spend_cents > 0) {
    findings.push({
      key: "spend",
      label: "Spend",
      prev_value: pri.spend_cents || 0,
      current_value: cur.spend_cents,
      severity: "info",
      threshold_label: null,
    });
  }

  // Conversions — informational delta. Drop to drift severity only when prior
  // had data — otherwise we're comparing to zero and every campaign looks
  // like an outlier.
  if (cur.conversions > 0) {
    findings.push({
      key: "conversions",
      label: "Conversions",
      prev_value: pri.conversions || 0,
      current_value: cur.conversions,
      severity: "info",
      threshold_label: null,
    });
  }

  return findings;
}

function aggregate(rows) {
  if (rows.length === 0) {
    return { spend_cents: 0, conversions: 0, frequency: null, ctr: null, cpm_cents: null, roas: null };
  }

  const totals = rows.reduce((a, r) => ({
    spend_cents: a.spend_cents + (r.spend_cents || 0),
    conversions: a.conversions + (r.conversions || 0),
    impressions: a.impressions + (r.impressions || 0),
    clicks: a.clicks + (r.clicks || 0),
    conversion_value_cents: a.conversion_value_cents + (r.conversion_value_cents || 0),
    weighted_freq: a.weighted_freq + (r.frequency || 0) * (r.impressions || 0),
  }), { spend_cents: 0, conversions: 0, impressions: 0, clicks: 0, conversion_value_cents: 0, weighted_freq: 0 });

  return {
    spend_cents: totals.spend_cents,
    conversions: totals.conversions,
    frequency: totals.impressions > 0 ? Math.round((totals.weighted_freq / totals.impressions) * 100) / 100 : null,
    ctr: totals.impressions > 0 ? Math.round((totals.clicks / totals.impressions) * 10000) / 100 : null,
    cpm_cents: totals.impressions > 0 ? Math.round((totals.spend_cents / totals.impressions) * 1000) : null,
    roas: totals.spend_cents > 0 ? Math.round((totals.conversion_value_cents / totals.spend_cents) * 100) / 100 : null,
  };
}

function driftFinding({ key, label, cur, prev, directionGood }) {
  const driftPct = ((cur - prev) / prev) * 100;
  const absPct = Math.abs(driftPct);
  const movingWrongDirection = directionGood === "up" ? driftPct < 0 : driftPct > 0;

  let severity;
  if (absPct < DRIFT_INFO_PCT) {
    severity = "info";
  } else if (absPct < DRIFT_WATCH_PCT) {
    severity = movingWrongDirection ? "watch" : "info";
  } else {
    severity = movingWrongDirection ? "warning" : "info";
  }

  return {
    key,
    label,
    prev_value: prev,
    current_value: cur,
    severity,
    threshold_label: `${driftPct >= 0 ? "+" : ""}${Math.round(driftPct)}% vs prior window`,
  };
}
