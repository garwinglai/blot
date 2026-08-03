// Pure helpers for the Key metrics card. No React, no I/O.
// Takes campaign + industry benchmarks, returns funnel stages, benchmark
// bars, and a one-line verdict. Per-objective configuration lives here.

import { formatCurrency, formatNumber } from "../shared";

const RESULT_LABELS = {
  Sales: "Purchases",
  Leads: "Leads",
  Traffic: "Link clicks",
  Awareness: "Reach",
  Engagement: "Engagements",
  "App promotion": "Installs",
  // Legacy spellings still stored on older rows.
  "Lead Generation": "Leads",
  Conversions: "Purchases",
  "App Promotion": "Installs",
};

function pct(value, decimals = 1) {
  if (value == null || isNaN(value)) return "—";
  return `${Number(value).toFixed(decimals)}%`;
}

// Build the 4-stage funnel for the campaign. Stages and rates are
// objective-aware: Sales/Leads/Conversions get the full reach → click →
// result → spend chain; Awareness collapses to reach + impressions.
export function buildFunnel(campaign, insights) {
  const reach = insights.reach || insights.impressions || 0;
  const clicks = insights.clicks || 0;
  const results = insights.conversions || 0;
  const spend = insights.spend || 0;
  const ctrPct = clicks && reach ? (clicks / reach) * 100 : 0;
  const cvrPct = results && clicks ? (results / clicks) * 100 : 0;
  const cpaCents = results && spend ? Math.round(spend / results) : 0;
  const resultLabel = RESULT_LABELS[campaign.objective] || "Results";

  if (campaign.objective === "Awareness") {
    return [
      {
        label: "People reached",
        count: reach,
        display: formatNumber(reach),
        tone: "bg-plum/40",
        rateLabel: insights.frequency ? `${insights.frequency.toFixed(2)}× avg frequency` : null,
      },
      {
        label: "Impressions",
        count: insights.impressions || 0,
        display: formatNumber(insights.impressions),
        tone: "bg-plum/30",
        rateLabel: insights.cpm ? `${formatCurrency(insights.cpm)} CPM` : null,
      },
    ];
  }

  return [
    {
      label: "Reached",
      count: reach,
      display: formatNumber(reach),
      tone: "bg-plum/30",
      rateLabel: ctrPct ? `${pct(ctrPct, 2)} CTR` : null,
    },
    {
      label: "Clicked",
      count: clicks,
      display: formatNumber(clicks),
      tone: "bg-plum/40",
      rateLabel: cvrPct ? `${pct(cvrPct, 2)} ${resultLabel.toLowerCase()} conv. rate` : null,
    },
    {
      label: resultLabel,
      count: results,
      display: formatNumber(results),
      tone: "bg-plum/50",
      rateLabel: cpaCents ? `${formatCurrency(cpaCents)} per ${resultLabel.toLowerCase().replace(/s$/, "")}` : null,
    },
  ];
}

// Maps "you" against industry median for the metrics that the new objective-
// aware benchmark file actually has data for. Returns [] when no published
// benchmark exists for the (industry × objective) cell — caller hides the
// pane entirely rather than guessing.
//
// `bench` shape from lookupBenchmark(industry, objective):
//   { ctr_pct, cvr_pct, cpc_cents, cpa_cents, cpl_cents, cpm_cents, roas }
//   — any field may be null when source data wasn't published for this cell.
export function buildBenchmarks(campaign, insights, bench) {
  if (!bench) return [];
  const obj = campaign.objective;

  const reach = insights.reach || insights.impressions || 0;
  const clicks = insights.clicks || 0;
  const results = insights.conversions || 0;
  const spend = insights.spend || 0;
  const ctrPct = clicks && reach ? (clicks / reach) * 100 : null;
  const cvrPct = results && clicks ? (results / clicks) * 100 : null;
  const cpcCents = clicks && spend ? Math.round(spend / clicks) : null;
  const cpaCents = results && spend ? Math.round(spend / results) : null;
  const roas = insights.purchaseRoas || null;

  const candidates = [];

  if (bench.ctr_pct != null && ctrPct != null) {
    candidates.push(makeBar({
      label: "CTR",
      actual: ctrPct,
      benchmark: bench.ctr_pct,
      higherBetter: true,
      format: (v) => pct(v, 2),
    }));
  }

  if (obj === "Lead Generation") {
    if (bench.cvr_pct != null && cvrPct != null) {
      candidates.push(makeBar({
        label: "Lead conv. rate",
        actual: cvrPct,
        benchmark: bench.cvr_pct,
        higherBetter: true,
        format: (v) => pct(v, 2),
      }));
    }
    if (bench.cpl_cents != null && cpaCents != null) {
      candidates.push(makeBar({
        label: "Cost per lead",
        actual: cpaCents,
        benchmark: bench.cpl_cents,
        higherBetter: false,
        format: (v) => formatCurrency(v),
      }));
    }
  } else if (obj === "Conversions") {
    if (bench.cvr_pct != null && cvrPct != null) {
      candidates.push(makeBar({
        label: "Purchase rate",
        actual: cvrPct,
        benchmark: bench.cvr_pct,
        higherBetter: true,
        format: (v) => pct(v, 2),
      }));
    }
    if (bench.roas != null && roas) {
      candidates.push(makeBar({
        label: "ROAS",
        actual: roas,
        benchmark: bench.roas,
        higherBetter: true,
        format: (v) => `${Number(v).toFixed(2)}×`,
      }));
    } else if (bench.cpa_cents != null && cpaCents != null) {
      candidates.push(makeBar({
        label: "Cost per purchase",
        actual: cpaCents,
        benchmark: bench.cpa_cents,
        higherBetter: false,
        format: (v) => formatCurrency(v),
      }));
    }
  } else if (obj === "Traffic") {
    if (bench.cpc_cents != null && cpcCents != null) {
      candidates.push(makeBar({
        label: "Cost per click",
        actual: cpcCents,
        benchmark: bench.cpc_cents,
        higherBetter: false,
        format: (v) => formatCurrency(v),
      }));
    }
  }
  // Awareness, Engagement, App Promotion: no published per-industry data yet
  // in the curated set — bars stay empty until we ingest a credible source.

  return candidates.filter(Boolean).slice(0, 4);
}

function makeBar({ label, actual, benchmark, higherBetter, format }) {
  if (!benchmark || actual == null) return null;
  const ratio = actual / benchmark;

  // Linear map: ratio 1.0 → 50%, ratio 0.4 → 10%, ratio 1.6 → 90%.
  // For "lower is better" metrics we flip so that better-than-bench sits left.
  const offset = higherBetter
    ? 50 + Math.min(Math.max((ratio - 1) * 50, -40), 40)
    : 50 - Math.min(Math.max((ratio - 1) * 50, -40), 40);

  const tone = toneFromRatio(ratio, higherBetter);
  const ratioLabel = describeRatio(ratio, higherBetter);

  return {
    label,
    actualDisplay: format(actual),
    benchmarkDisplay: format(benchmark),
    position: offset,
    tone,
    ratioLabel,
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

// One-line verdict computed from benchmark deltas. Picks the strongest signal
// (best metric) and the weakest (worst metric) and writes a sentence.
// Deterministic — no LLM.
export function buildVerdict(bars) {
  if (!bars.length) return null;
  const ranked = [...bars].sort((a, b) => severity(a.tone) - severity(b.tone));
  const worst = ranked[0];
  const best = ranked[ranked.length - 1];

  if (worst.tone === "good") {
    return `Performing strongly across the board — ${best.label.toLowerCase()} is your best signal.`;
  }
  if (worst.tone === "concern") {
    return `${worst.label} is the weak link (${worst.ratioLabel}). Focus there before scaling.`;
  }
  if (worst.tone === "watch") {
    return `${best.label} is strong (${best.ratioLabel}); ${worst.label.toLowerCase()} is below average and worth a look.`;
  }
  return `Within typical ranges. ${best.label} is your strongest metric.`;
}

function severity(tone) {
  return { concern: 0, watch: 1, typical: 2, good: 3 }[tone] ?? 2;
}
