"use client";

import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";

function fmt(n) {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

const BAR_COLORS = {
  Spend: "bg-plum/20",
  Impressions: "bg-slate/10",
  Clicks: "bg-slate/10",
  Conversions: "bg-slate/10",
  Revenue: "bg-emerald/20",
};

export default function ProjectedOutcomes({ dashboard }) {
  if (!dashboard?.funnel) return null;

  const { funnel, benchmarks, industry } = dashboard;
  const breakEven = funnel.revenueDollars != null && funnel.revenueDollars >= funnel.spendDollars;

  const stages = [
    { label: "Spend", value: `$${fmt(funnel.spendDollars)}`, raw: funnel.spendDollars },
    { label: "Impressions", value: fmt(funnel.impressions), raw: funnel.impressions, rate: `$${((benchmarks.cpm_low_cents + benchmarks.cpm_high_cents) / 200).toFixed(1)} CPM` },
    { label: "Clicks", value: fmt(funnel.clicks), raw: funnel.clicks, rate: `${benchmarks.ctr_pct}% CTR` },
    { label: "Conversions", value: fmt(funnel.conversions), raw: funnel.conversions, rate: `${benchmarks.conversion_rate_pct}% conv` },
  ];
  if (funnel.revenueDollars != null) {
    stages.push({ label: "Revenue", value: `$${fmt(funnel.revenueDollars)}`, raw: funnel.revenueDollars, rate: `$${Math.round(dashboard.aovCents / 100)} AOV` });
  }

  const maxRaw = Math.max(...stages.map((s) => s.raw || 0));

  return (
    <div role="img" aria-label={`Projected funnel: ${stages.map((s) => `${s.label} ${s.value}`).join(", ")}`}>
      <h4 className="text-sm font-medium text-ink mb-3">Projected Outcomes</h4>

      <div className="space-y-1.5">
        {stages.map((stage, i) => {
          const widthPct = maxRaw > 0 ? Math.max((stage.raw / maxRaw) * 100, 12) : 100;
          return (
            <div key={stage.label}>
              {i > 0 && stage.rate && (
                <p className="text-[10px] text-slate/60 pl-2 mb-0.5">{stage.rate}</p>
              )}
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate w-20 shrink-0 text-right">{stage.label}</span>
                <div className="flex-1 min-w-0">
                  <div
                    className={`${BAR_COLORS[stage.label] || "bg-slate/10"} rounded px-2.5 py-1 transition-all`}
                    style={{ width: `${widthPct}%` }}
                  >
                    <span className="text-[13px] font-semibold text-ink whitespace-nowrap">{stage.value}</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {funnel.revenueDollars != null && (
        <div className={`flex items-center gap-1.5 mt-3 ${breakEven ? "text-emerald-600" : "text-amber-500"}`}>
          {breakEven
            ? <CheckCircleIcon className="w-4 h-4 shrink-0" />
            : <ExclamationTriangleIcon className="w-4 h-4 shrink-0" />}
          <p className="text-[12px]">
            {breakEven
              ? "Projected revenue exceeds ad spend."
              : "Projected revenue is below ad spend — profitability may take time as Meta optimizes."}
          </p>
        </div>
      )}

      <p className="text-[11px] text-slate/60 mt-2">
        Estimates based on {industry} industry averages. Actual results will vary.
      </p>
    </div>
  );
}
