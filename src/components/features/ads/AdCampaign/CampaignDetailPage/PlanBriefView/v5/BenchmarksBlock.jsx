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
  const bandsByMetric = new Map(expectedBands.map((b) => [b.metric, b]));

  const rows = [
    rowFromBand(bandsByMetric.get("impression"), "Total times your ad will appear"),
    rowFromBand(bandsByMetric.get("click"), "Of impressions that click your ad"),
    rowFromBand(bandsByMetric.get("atc"), "Of clicks that add to cart"),
    rowFromBand(bandsByMetric.get("cpc"), "What each click to your site costs"),
    rowCostPerSale(hypothesis, "What each completed purchase is likely to cost"),
    rowRoas(hypothesis, bandsByMetric.get("roas"), "Revenue per dollar of ad spend"),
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

// "Cost per sale" is the PROJECTED cost to win a customer — what they'll
// actually pay — pulled from the budget cascade's projection
// (hypothesis.projected_outcomes.per_sale). This is the same number the plan's
// expected-CPA line and the chat narration use, so the three never disagree.
// It is NOT target_cpa_band (AOV × margin), which is the break-even ceiling the
// founder is aiming UNDER — that lives in the plan's target line, not here under
// "your actual numbers will land somewhere in these ranges." Falls back to the
// target band only when the cascade produced no projection.
function rowCostPerSale(hypothesis, description) {
  const perSale = hypothesis?.projected_outcomes?.per_sale;
  let lowCents = perSale?.cpa_low_cents;
  let highCents = perSale?.cpa_high_cents;
  if (lowCents == null || highCents == null) {
    const target = hypothesis?.target_cpa_band;
    lowCents = target?.low_cents;
    highCents = target?.high_cents;
  }
  if (lowCents == null || highCents == null) return null;
  const low = Math.round(lowCents / 100);
  const high = Math.round(highCents / 100);
  return {
    label: "Cost per sale",
    description,
    rangeText: `$${low.toLocaleString()}–$${high.toLocaleString()}`,
  };
}

// ROAS = revenue per dollar of ad spend = AOV ÷ cost per sale. We derive it from
// the SAME projection that drives the cost-per-sale row (projected_outcomes.
// per_sale) so the two rows agree: a higher cost per sale means a lower return.
// A high CPA maps to the low ROAS end and vice versa. Falls back to the category
// benchmark band only when the projection is missing.
function rowRoas(hypothesis, cacheBand, description) {
  const perSale = hypothesis?.projected_outcomes?.per_sale;
  const aov = perSale?.aov_cents;
  const cpaLow = perSale?.cpa_low_cents;
  const cpaHigh = perSale?.cpa_high_cents;
  if (aov > 0 && cpaLow > 0 && cpaHigh > 0) {
    const roasLow = aov / cpaHigh; // worst case: highest cost per sale
    const roasHigh = aov / cpaLow; // best case: lowest cost per sale
    return {
      label: "Return on ad spend",
      description,
      rangeText: `${roasLow.toFixed(1)}×–${roasHigh.toFixed(1)}×`,
    };
  }
  return rowFromBand(cacheBand, description);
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
