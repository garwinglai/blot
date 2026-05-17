"use client";

import Disclosure from "./Disclosure";

// Founder-view of what this plan does for the business: per-sale economics
// + plan-level rollup. Numbers come from v5.hypothesis.projected_outcomes,
// produced by the strategist's cascade (LLM funnel_estimator for new
// accounts, past-data aggregation for users with Meta history, point-CPA
// for product/network learnings).
export default function ExpectedOutcomes({ v5 }) {
  const outcomes = v5?.hypothesis?.projected_outcomes || null;
  if (!outcomes) return <EmptyState />;
  if (!outcomes.per_sale) return <CpaOnly outcomes={outcomes} />;
  return <PrimarySurface outcomes={outcomes} />;
}

function PrimarySurface({ outcomes }) {
  const { per_sale, source } = outcomes;
  return (
    <div>
      <Lead perSale={per_sale} />
      <ProfitabilityTable perSale={per_sale} />
      <p className="mt-2 text-[11px] text-slate leading-relaxed">{legendNoteFor(source)}</p>
      <Disclosure outcomes={outcomes} />
    </div>
  );
}

function ProfitabilityTable({ perSale }) {
  const rows = [
    { label: "Gross profit per sale", value: dollars(perSale.gross_per_sale_cents) },
    { label: "Cost to acquire a customer", value: range(perSale.cpa_low_cents, perSale.cpa_high_cents) },
    { label: "Net profit per sale", value: range(perSale.net_low_cents, perSale.net_high_cents) },
  ];
  return (
    <div className="mt-4 overflow-hidden rounded-lg border border-slate/20">
      <table className="w-full">
        <tbody className="divide-y divide-slate/15">
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="px-4 py-2.5 text-[13px] text-ink/75">{r.label}</td>
              <td className="px-4 py-2.5 text-[13px] text-right font-medium text-ink tabular-nums">{r.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CpaOnly({ outcomes }) {
  const r = outcomes.projected_cpa_range_cents;
  return (
    <div>
      <p className="text-[14px] text-ink/85 leading-relaxed">
        Projected cost per customer: <span className="font-medium text-ink">{dollars(r.low)} to {dollars(r.high)}</span>. Add a product margin to see profit per sale.
      </p>
      <p className="mt-2 text-[11px] text-slate leading-relaxed">{legendNoteFor(outcomes.source)}</p>
      <Disclosure outcomes={outcomes} />
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-lg border border-slate/15 bg-paper px-4 py-3.5">
      <p className="text-[13px] text-ink/80 leading-relaxed">
        Blot couldn't confidently project this campaign yet. Connect Meta or share a past CPA so Blot can sharpen these numbers.
      </p>
    </div>
  );
}

function Lead({ perSale }) {
  const { verdict, net_low_cents, net_high_cents } = perSale;
  if (verdict === "healthy") {
    return (
      <p className="text-[14px] text-ink leading-relaxed">
        You keep <strong className="font-semibold">{dollars(net_low_cents)} to {dollars(net_high_cents)}</strong> per sale after ad costs.
      </p>
    );
  }
  if (verdict === "tight") {
    return (
      <p className="text-[14px] text-ink leading-relaxed">Tight margins at the high end of cost.</p>
    );
  }
  return (
    <p className="text-[14px] text-ink leading-relaxed">Your product is projected to lose money across the cost range.</p>
  );
}

// Short, factual legend describing what data source the cascade used.
// Mirrors the cascade enum in computeBudgetRecommendation.
function legendNoteFor(source) {
  switch (source) {
    case "funnel_estimator_sourced":
      return "Sourced from 2024-2025 industry data";
    case "funnel_estimator_grounded":
      return "Sourced from current industry data (web-fetched)";
    case "relevance_matched_funnel":
      return "Based on your past Meta campaigns";
    case "relevance_matched_partial":
      return "Blended from your past campaigns and industry data";
    case "layer_0_product_learnings":
      return "Based on prior Blot campaigns on this product";
    case "layer_2_blot_network":
      return "Based on Blot platform data for this segment";
    case "calibrated_past_campaigns":
      return "Based on your calibrated past campaign data";
    case "benchmarks_funnel":
    case "benchmarks_published_cpa":
      return "Based on published industry benchmarks";
    default:
      return "Sourced from current available data";
  }
}

function dollars(cents) {
  if (cents == null) return "$—";
  const abs = Math.abs(cents);
  const sign = cents < 0 ? "-" : "";
  if (abs % 100 === 0) return `${sign}$${Math.round(abs / 100).toLocaleString()}`;
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

function range(lowCents, highCents) {
  if (lowCents === highCents) return dollars(lowCents);
  return `${dollars(lowCents)} to ${dollars(highCents)}`;
}
