"use client";

// Benchmarks — the five numbers that actually run an ad campaign,
// distilled from the strategist's full 15-band catalog. Funnel-rate
// cascade tells the user "is the ad good, is the click landing,
// is the offer converting", and the three dollar metrics tell them
// "what does it cost and what comes back". Full band catalog still
// lives on plan_data.hypothesis.expected_bands for analyzer/post-launch
// use; this surface stays a clean pre-launch read.
export default function BenchmarksBlock({ plan }) {
  const hypothesis = plan?.plan_data?.hypothesis || {};
  const expectedBands = hypothesis.expected_bands || [];
  const targetCpa = hypothesis.target_cpa_band;
  const bandsByMetric = new Map(expectedBands.map((b) => [b.metric, b]));

  const rows = [
    rowFromBand(bandsByMetric.get("impression"), "Total times your ad will appear"),
    rowFromBand(bandsByMetric.get("click"), "Of impressions that click your ad"),
    rowFromBand(bandsByMetric.get("atc"), "Of clicks that add to cart"),
    rowFromBand(bandsByMetric.get("cpc"), "What each click to your site costs"),
    rowFromTargetCpa(targetCpa, "What each completed purchase costs"),
    rowFromBand(bandsByMetric.get("roas"), "Revenue per dollar of ad spend"),
  ].filter(Boolean);

  if (rows.length === 0) {
    return (
      <p className="text-[13px] text-slate">
        Benchmark ranges aren't available for this plan yet.
      </p>
    );
  }

  return (
    <div>
      <p className="text-[13px] text-slate leading-relaxed mb-4">
        Once your ads run, your actual numbers will land somewhere in these ranges.
      </p>
      <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper">
        {rows.map((row, i) => (
          <BenchmarkRow key={row.label} row={row} isLast={i === rows.length - 1} />
        ))}
      </div>
    </div>
  );
}

function BenchmarkRow({ row, isLast }) {
  return (
    <div className={`grid grid-cols-[1fr_auto] gap-6 items-baseline px-4 py-3.5 ${isLast ? "" : "border-b border-slate/8"}`}>
      <div>
        <p className="text-[13px] text-ink">{row.label}</p>
        <p className="text-[12px] text-slate/70 mt-0.5">{row.description}</p>
      </div>
      <span className="text-[14px] tabular-nums text-ink font-medium">{row.rangeText}</span>
    </div>
  );
}

function rowFromBand(band, description) {
  if (!band || band.low == null || band.high == null) return null;
  return {
    label: band.display_name,
    description,
    rangeText: formatRange(band.low, band.high, band.unit),
  };
}

function rowFromTargetCpa(cpa, description) {
  if (!cpa || cpa.low_cents == null || cpa.high_cents == null) return null;
  const low = Math.round(cpa.low_cents / 100);
  const high = Math.round(cpa.high_cents / 100);
  return {
    label: "Cost per sale",
    description,
    rangeText: `$${low.toLocaleString()}–$${high.toLocaleString()}`,
  };
}

function formatRange(low, high, unit) {
  switch (unit) {
    case "rate_pct": return fmtPctRange(low, high);
    case "cost_usd": return `$${low.toFixed(2)}–$${high.toFixed(2)}`;
    case "ratio": return `${low.toFixed(1)}×–${high.toFixed(1)}×`;
    case "currency_cents": return `$${Math.round(low / 100).toLocaleString()}–$${Math.round(high / 100).toLocaleString()}`;
    case "count": return `${fmtCount(low)}–${fmtCount(high)}`;
    default: return `${low}–${high}`;
  }
}

function fmtCount(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

function fmtPctRange(low, high) {
  const max = Math.max(low, high);
  const fmt = max < 1
    ? (v) => v.toFixed(2)
    : max < 5 ? (v) => v.toFixed(1) : (v) => String(Math.round(v));
  return `${fmt(low)}–${fmt(high)}%`;
}
