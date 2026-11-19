/**
 * What is working and what needs adjusting, as two short lists with the number in each line.
 *
 * ⚠️ DERIVED, NOT ASKED OF THE MODEL, AND THAT WAS A DELIBERATE CHOICE. Having the analyzer name
 * these would mean new fields on a structured output that already sits near its ceiling (past 24
 * optional or 16 nullable properties the call 400s), and it would put the model back to typing
 * figures, which is the habit this whole block exists to end. Every benchmark already carries a
 * `position` and a `lower_is_better`, so which side a metric falls on is arithmetic.
 *
 * ⚠️ `position` IS NOT A VERDICT ON ITS OWN. "above" is good for a click rate and bad for a cost,
 * and reading it without `lower_is_better` is how a report congratulates someone for paying five
 * times the going rate to be seen. The pairing is the whole logic here.
 *
 * Pure.
 */

import { readTrust, isDeliveryMetric, mayJudge } from "./readTrust";

const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : null);

/**
 * @param {Object} facts - the persisted fact sheet
 * @returns {{working: Array, needsWork: Array}|null} null when nothing has a band to be judged by
 */
export function readReportSignals(facts) {
  const metrics = Array.isArray(facts?.benchmarks?.metrics) ? facts.benchmarks.metrics : [];
  const working = [];
  const needsWork = [];

  const trust = readTrust(facts);
  for (const m of metrics) {
    const value = num(m?.your_value);
    // ⚠️ THE FACT SHEET SAYS "in_range", NOT "within". Only "within" was skipped, so a click rate
    // sitting inside its band was filed under Needs adjustment. Both mean normal.
    if (value == null || !m?.position || m.position === "within" || m.position === "in_range") continue;
    // A rate the data cannot carry yet is not graded at all (see readTrust).
    if (!mayJudge(trust, isDeliveryMetric(m.key))) continue;
    // The pairing: beating a band you want to be high, or one you want to be low.
    const good = m.lower_is_better ? m.position === "below" : m.position === "above";
    (good ? working : needsWork).push({
      key: m.key,
      label: m.label || m.key,
      value: formatValue(value, m.unit),
      band: `${formatValue(m.low, m.unit)} to ${formatValue(m.high, m.unit)}`,
    });
  }

  // The funnel's own leak, which no published band covers: clicks paid for that never arrived.
  const arrival = facts?.funnel?.page_arrival;
  if (arrival?.worse_than_expected && num(arrival.excess_lost)) {
    needsWork.push({
      key: "page_arrival",
      label: "Clicks that never reach your page",
      value: `${arrival.excess_lost} lost`,
      band: `${Math.round(100 - (num(arrival.expected_pct) ?? 0))}% normally arrive`,
    });
  }

  if (!working.length && !needsWork.length) return null;
  return { working, needsWork };
}

/**
 * ⚠️ THE BAND AND THE VALUE ARE IN THE SAME UNIT BUT NOT ALWAYS THE SAME SCALE. `cents` bands
 * carry whole cents while percentages carry percents, and formatting them with one rule is how a
 * $155.90 CPM ends up rendered as 15590%.
 */
function formatValue(v, unit) {
  const n = num(v);
  if (n == null) return "";
  if (unit === "cents") return `$${(n / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (unit === "pct") return `${n}%`;
  return String(n);
}
