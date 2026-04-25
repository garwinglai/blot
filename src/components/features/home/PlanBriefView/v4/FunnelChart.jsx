"use client";

import { Fragment } from "react";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";

function fmt(n) {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

function dollars(cents) {
  if (cents == null) return "—";
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

// Builds the projection model from industry benchmarks. Branches on plan
// shape: ongoing plans express things per-day (spend) and per-week (sales)
// because total spend isn't known. Timeline plans show committed totals.
function deriveProjections(vm, industry) {
  const benchmarks = lookupIndustryBenchmarks(industry);
  const dailyCents = vm.dailyCents;
  if (!benchmarks || !dailyCents) return null;

  const isOngoing = vm.durationDays == null;
  const horizonDays = vm.durationDays || 7;
  const horizonSpendCents = dailyCents * horizonDays;

  const avgCpm = (benchmarks.cpm_low_cents + benchmarks.cpm_high_cents) / 2;
  const impressions = Math.round((horizonSpendCents / avgCpm) * 1000);
  const clicks = Math.round(impressions * (benchmarks.ctr_pct / 100));
  const conversions = Math.round(clicks * (benchmarks.conversion_rate_pct / 100));
  const aov = vm.economics?.aovCents || 0;
  const margin = vm.economics?.marginPercent || 0;
  const cacTargetCents = vm.economics?.targetCpaCents;
  const grossPerSaleCents = Math.round(aov * (margin / 100));
  const profitPerSaleCents = cacTargetCents != null ? grossPerSaleCents - cacTargetCents : null;
  const cpaProjectedCents = conversions > 0 ? Math.round(horizonSpendCents / conversions) : null;
  const roas = cpaProjectedCents ? aov / cpaProjectedCents : 0;

  return {
    isOngoing, horizonDays, horizonSpendCents, dailyCents,
    impressions, clicks, conversions,
    cpaProjectedCents, profitPerSaleCents, roas,
  };
}

function buildRows(p) {
  return [
    {
      label: p.isOngoing ? "Spend per day" : `Spend (${p.horizonDays} days)`,
      projected: p.isOngoing ? `${dollars(p.dailyCents)}/day` : dollars(p.horizonSpendCents),
    },
    { label: "Impressions", projected: fmt(p.impressions) },
    { label: "Clicks", projected: fmt(p.clicks) },
    { label: p.isOngoing ? "Sales per week" : "Sales", projected: fmt(p.conversions) },
    { label: "Cost per sale", projected: dollars(p.cpaProjectedCents) },
    { label: "Profit per sale", projected: dollars(p.profitPerSaleCents), accent: true },
    { label: "Return on ad spend", projected: `${p.roas.toFixed(1)}×` },
  ];
}

// Table funnel — projected vs actuals as 2 columns with col headers. Honest
// about what's known pre-launch (projections only) vs. post-launch (actuals
// fill in). Profit per sale accented in plum as the headline metric.
export default function FunnelChart({ vm, brandKit }) {
  if (!vm) return null;
  const industry = brandKit?.business?.industry || brandKit?.industry || null;
  const p = deriveProjections(vm, industry);
  if (!p) {
    return (
      <div className="rounded-xl border border-slate/15 px-4 py-6 text-center">
        <p className="text-[12px] text-slate">Add your industry in Brand Kit to see projections.</p>
      </div>
    );
  }
  const rows = buildRows(p);

  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-4">
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-5 items-baseline">
        <span />
        <span className="text-[10px] uppercase tracking-wide text-slate text-right pb-2 border-b border-slate/15">Projected</span>
        <span className="text-[10px] uppercase tracking-wide text-slate text-right pb-2 border-b border-slate/15 w-16">Actuals</span>
        {rows.map((row) => (
          <Fragment key={row.label}>
            <span className="text-[12px] text-ink/70 py-1.5 border-b border-slate/8 last:border-b-0">{row.label}</span>
            <span className={`text-[14px] tabular-nums text-right py-1.5 border-b border-slate/8 last:border-b-0 ${row.accent ? "text-plum font-medium" : "text-ink font-medium"}`}>{row.projected}</span>
            <span className="text-[14px] text-slate/40 tabular-nums text-right py-1.5 border-b border-slate/8 last:border-b-0">—</span>
          </Fragment>
        ))}
      </div>
      <p className="text-[11px] text-slate/60 mt-3">
        Projected from industry benchmarks. Actuals fill in after launch.
      </p>
    </div>
  );
}
