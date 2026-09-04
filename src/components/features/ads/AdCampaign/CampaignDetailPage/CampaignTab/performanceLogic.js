// Pure helpers for the Key metrics card. No React, no I/O.
// Takes campaign insights + resolved industry benchmarks and returns the
// "Vs industry" bars. Per-objective configuration lives here.

// Direct module paths, not the shared barrel — this file stays free of the
// React components the barrel re-exports.
import { formatCurrency } from "../shared/utils";
import { objectiveFamily } from "../shared/funnelStages";
import { displayCtr } from "../shared/utils";

function pct(value, decimals = 1) {
  if (value == null || isNaN(value)) return "—";
  return `${Number(value).toFixed(decimals)}%`;
}

// Which benchmark bars each objective family gets, beyond the CTR bar every
// campaign shows. Each entry reads one field off the resolved benchmark and one
// off the campaign's live insights; a bar only renders when both are present.
// `alt` is a second choice for the same slot — Sales prefers ROAS and falls
// back to cost per purchase when the benchmark set has no ROAS for this cell.
//
// ⚠️ A FACTORY, NOT A CONSTANT. It used to be a module-level object holding
// `format: formatCurrency` as a bare function reference, which had no way to
// know the ad account's currency — so a EUR account's cost-per-purchase bar
// rendered with a "$". `money` is the formatter already bound to the account.
function barsByFamily(money) {
  return {
    sales: [
      { label: "Purchase rate", benchKey: "cvr_pct", actualKey: "cvrPct", higherBetter: true, format: (v) => pct(v, 2) },
      {
        label: "ROAS", benchKey: "roas", actualKey: "roas", higherBetter: true, format: (v) => `${Number(v).toFixed(2)}×`,
        alt: { label: "Cost per purchase", benchKey: "cpa_cents", actualKey: "cpaCents", higherBetter: false, format: money },
      },
    ],
    leads: [
      { label: "Lead conv. rate", benchKey: "cvr_pct", actualKey: "cvrPct", higherBetter: true, format: (v) => pct(v, 2) },
      { label: "Cost per lead", benchKey: "cpl_cents", actualKey: "cpaCents", higherBetter: false, format: money },
    ],
    traffic: [
      { label: "Cost per click", benchKey: "cpc_cents", actualKey: "cpcCents", higherBetter: false, format: money },
    ],
    // Awareness, engagement and app promotion have no published per-industry
    // conversion data in the curated set, but CPM resolves at every layer of the
    // cascade — so cost to reach a thousand people is the one honest comparison.
    awareness: [
      { label: "CPM", benchKey: "cpm_cents", actualKey: "cpm", higherBetter: false, format: money },
    ],
    engagement: [
      { label: "CPM", benchKey: "cpm_cents", actualKey: "cpm", higherBetter: false, format: money },
    ],
    app: [
      { label: "Cost per install", benchKey: "cpa_cents", actualKey: "cpaCents", higherBetter: false, format: money },
    ],
    default: [],
  };
}

// Maps "you" against the industry median for the metrics this (industry ×
// objective) cell actually has published data for. Returns [] when nothing
// resolves — the caller hides the pane rather than guessing.
//
// `bench` shape from the benchmarks route:
//   { ctr_pct, cvr_pct, cpc_cents, cpa_cents, cpl_cents, cpm_cents, roas }
//   — any field may be null when source data wasn't published for this cell.
export function buildBenchmarks(campaign, insights, bench, currency = "USD") {
  if (!bench) return [];

  // Bound once so every money bar in this set reads in the account's currency.
  const money = (v) => formatCurrency(v, currency);

  const clicks = insights.clicks || 0;
  const results = insights.conversions || 0;
  const spend = insights.spend || 0;

  const actuals = {
    /**
     * ⚠️ THIS DIVIDED CLICKS BY REACH. CTR is per IMPRESSION, and the clicks
     * were all-clicks rather than link clicks, so the figure graded against the
     * ctr_pct benchmark was neither. Meta publishes the rate — read it.
     */
    ctrPct: displayCtr(insights),
    cvrPct: results && clicks ? (results / clicks) * 100 : null,
    cpcCents: clicks && spend ? Math.round(spend / clicks) : null,
    cpaCents: results && spend ? Math.round(spend / results) : null,
    cpm: insights.cpm || null,
    roas: insights.purchaseRoas || null,
  };

  const specs = [
    { label: "Link CTR", benchKey: "ctr_pct", actualKey: "ctrPct", higherBetter: true, format: (v) => pct(v, 2) },
    ...(() => {
      const families = barsByFamily(money);
      return families[objectiveFamily(campaign.objective)] || families.default;
    })(),
  ];

  const bars = specs.map((spec) => barFor(spec, bench, actuals) || (spec.alt && barFor(spec.alt, bench, actuals)));

  return bars.filter(Boolean).slice(0, 4);
}

function barFor({ label, benchKey, actualKey, higherBetter, format }, bench, actuals) {
  return makeBar({
    label,
    actual: actuals[actualKey],
    benchmark: bench[benchKey],
    higherBetter,
    format,
  });
}

function makeBar({ label, actual, benchmark, higherBetter, format }) {
  if (!benchmark || actual == null) return null;
  const ratio = actual / benchmark;

  // Linear map: ratio 1.0 → 50%, ratio 0.4 → 10%, ratio 1.6 → 90%.
  // For "lower is better" metrics we flip so that better-than-bench sits left.
  const offset = higherBetter
    ? 50 + Math.min(Math.max((ratio - 1) * 50, -40), 40)
    : 50 - Math.min(Math.max((ratio - 1) * 50, -40), 40);

  return {
    label,
    actualDisplay: format(actual),
    benchmarkDisplay: format(benchmark),
    position: offset,
    tone: toneFromRatio(ratio, higherBetter),
    ratioLabel: describeRatio(ratio, higherBetter),
  };
}

function toneFromRatio(ratio, higherBetter) {
  if (higherBetter) {
    if (ratio >= 1.2) return "good";
    if (ratio >= 0.8) return "typical";
    if (ratio >= 0.5) return "watch";
    return "concern";
  }
  if (ratio <= 0.8) return "good";
  if (ratio <= 1.2) return "typical";
  if (ratio <= 1.5) return "watch";
  return "concern";
}

function describeRatio(ratio, higherBetter) {
  const pctOff = Math.round((ratio - 1) * 100);
  if (Math.abs(pctOff) < 8) return "typical";
  const direction = pctOff > 0 ? "above" : "below";
  const goodSide = higherBetter ? "above" : "below";
  const adjective = direction === goodSide ? "ahead" : "behind";
  return `${Math.abs(pctOff)}% ${adjective}`;
}
