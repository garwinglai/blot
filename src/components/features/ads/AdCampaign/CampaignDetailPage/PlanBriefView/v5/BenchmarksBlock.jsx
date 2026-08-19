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

  // ⚠️ THIS BLOCK SAID "COST PER SALE" ON EVERY CAMPAIGN, whatever it optimised
  // for. A lead campaign showed the cost of a purchase it never asked Meta for,
  // and a return on ad spend built by pricing each signup at the product's full
  // price. What one result IS decides both the label and whether a return
  // figure exists at all.
  const basis = hypothesis.projected_outcomes?.result_basis
    || hypothesis.expected_unit_economics?.result_basis
    || "sale";
  const noun = RESULT_NOUN[basis] || RESULT_NOUN.sale;

  const rows = [
    rowFromBand(bandsByMetric.get("impression"), "Total times your ad will appear"),
    rowFromBand(bandsByMetric.get("click"), "Of impressions that click your ad"),
    rowFromBand(bandsByMetric.get("atc"), "Of clicks that add to cart"),
    rowFromBand(bandsByMetric.get("cpc"), "What each click to your site costs"),
    rowCostPerResult(hypothesis, noun),
    // No sale behind the result means no return to show. An awareness campaign
    // graded on ROAS is reach measured against a bar it was never buying.
    basis === "none" ? null : rowRoas(hypothesis, bandsByMetric.get("roas"), noun),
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

/**
 * What one RESULT of this campaign is called, in the owner's words. `none` is a
 * campaign buying attention, where the result is the click itself.
 */
const RESULT_NOUN = {
  sale: { label: "sale", cost: "What each completed purchase is likely to cost" },
  lead: { label: "lead", cost: "What each lead is likely to cost" },
  install: { label: "install", cost: "What each install is likely to cost" },
  none: { label: "result", cost: "What each result is likely to cost" },
};

// The PROJECTED cost to win one result — what they'll actually pay — pulled from
// the budget cascade's projection (hypothesis.projected_outcomes.per_sale). This
// is the same number the plan's expected-CPA line and the chat narration use, so
// the three never disagree. It is NOT target_cpa_band (value × margin), which is
// the break-even ceiling the founder is aiming UNDER — that lives in the plan's
// target line, not here under "your actual numbers will land somewhere in these
// ranges." Falls back to the target band only when the cascade produced no
// projection.
function rowCostPerResult(hypothesis, noun) {
  const description = noun.cost;
  const projected = hypothesis?.projected_outcomes || null;
  const perSale = projected?.per_sale;
  /**
   * ⚠️ WHAT A RESULT COSTS IS KNOWABLE EVEN WHEN WHAT IT IS WORTH IS NOT, so the
   * cost range comes from the projection itself rather than from `per_sale` —
   * which now goes null on a lead campaign nobody has valued. Reading it off
   * per_sale alone would drop the one number that campaign CAN show.
   */
  let lowCents = projected?.projected_cpa_range_cents?.low ?? perSale?.cpa_low_cents;
  let highCents = projected?.projected_cpa_range_cents?.high ?? perSale?.cpa_high_cents;
  if (lowCents == null || highCents == null) {
    // ⚠️ THE TARGET BAND IS SALE-DERIVED (value × margin), so it may only stand
    // in when a result IS a sale. Showing it as "cost per lead" or "cost per
    // result" would put a purchase number under a label that never asked Meta
    // for a purchase — the same unit error one row down.
    if (noun.label !== "sale") return null;
    const target = hypothesis?.target_cpa_band;
    lowCents = target?.low_cents;
    highCents = target?.high_cents;
  }
  if (lowCents == null || highCents == null) return null;
  const low = Math.round(lowCents / 100);
  const high = Math.round(highCents / 100);
  return {
    label: `Cost per ${noun.label}`,
    description,
    rangeText: `$${low.toLocaleString()}–$${high.toLocaleString()}`,
  };
}

// ROAS = revenue per dollar of ad spend = AOV ÷ cost per sale. We derive it from
// the SAME projection that drives the cost-per-sale row (projected_outcomes.
// per_sale) so the two rows agree: a higher cost per sale means a lower return.
// A high CPA maps to the low ROAS end and vice versa. Falls back to the category
// benchmark band only when the projection is missing.
function rowRoas(hypothesis, cacheBand, noun) {
  const description = noun.label === "sale"
    ? "Revenue per dollar of ad spend"
    : `Revenue per dollar of ad spend, counting what one ${noun.label} is worth`;
  const perSale = hypothesis?.projected_outcomes?.per_sale;
  // ⚠️ WHAT A RESULT IS WORTH, not the product's price. On a lead campaign those
  // differ by the close rate, and dividing by the price is what produced a
  // return figure four times too kind.
  const aov = perSale?.value_per_result_cents ?? perSale?.aov_cents;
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
