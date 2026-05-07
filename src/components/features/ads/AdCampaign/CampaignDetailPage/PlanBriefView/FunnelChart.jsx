"use client";

import { Fragment } from "react";
import V5FunnelTable from "./v5/V5FunnelTable";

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

// Builds the projection model from cascade-resolved benchmarks (Layer 1
// platform > Layer 2 sourced industry × objective > Layer 3 pooled industry).
// Branches on plan shape: ongoing plans express things per-day; timeline
// plans show committed totals.
function deriveProjections(vm, benchmarks) {
  const dailyCents = vm.dailyCents;
  if (!benchmarks?.cpmCents || benchmarks.ctrPct == null || benchmarks.cvrPct == null || !dailyCents) return null;

  const isOngoing = vm.durationDays == null;
  const horizonDays = vm.durationDays || 7;
  const horizonSpendCents = dailyCents * horizonDays;

  const impressions = Math.round((horizonSpendCents / benchmarks.cpmCents) * 1000);
  const clicks = Math.round(impressions * (benchmarks.ctrPct / 100));
  const conversions = Math.round(clicks * (benchmarks.cvrPct / 100));
  const aov = vm.economics?.aovCents || 0;
  const margin = vm.economics?.marginPercent || 0;
  const cacTargetCents = vm.economics?.targetCpaCents;
  const grossPerSaleCents = Math.round(aov * (margin / 100));
  const profitPerSaleCents = cacTargetCents != null ? grossPerSaleCents - cacTargetCents : null;
  const cpaProjectedCents = conversions > 0 ? Math.round(horizonSpendCents / conversions) : null;
  const roas = cpaProjectedCents ? aov / cpaProjectedCents : 0;

  // Variance band — derived from CPM low/high (largest source of cost variance,
  // ~2× spread in industry benchmarks). When the spread between low and high
  // CPA exceeds 10%, surface the range so the user knows the precise dollar
  // number is one point on a continuum, not a guarantee. Uses the same band
  // shape the intake slider shows so all surfaces agree.
  let cpaRangeCents = null;
  if (
    benchmarks.cpmLowCents > 0 &&
    benchmarks.cpmHighCents > 0 &&
    benchmarks.cpmHighCents > benchmarks.cpmLowCents
  ) {
    const lowImpressions = Math.round((horizonSpendCents / benchmarks.cpmLowCents) * 1000);
    const highImpressions = Math.round((horizonSpendCents / benchmarks.cpmHighCents) * 1000);
    const lowConversions = Math.round(lowImpressions * (benchmarks.ctrPct / 100) * (benchmarks.cvrPct / 100));
    const highConversions = Math.round(highImpressions * (benchmarks.ctrPct / 100) * (benchmarks.cvrPct / 100));
    // Low CPM => high conversion volume => low CPA (best case)
    // High CPM => low conversion volume => high CPA (worst case)
    const bestCpa = lowConversions > 0 ? Math.round(horizonSpendCents / lowConversions) : null;
    const worstCpa = highConversions > 0 ? Math.round(horizonSpendCents / highConversions) : null;
    if (bestCpa != null && worstCpa != null && worstCpa > bestCpa) {
      const spreadPct = (worstCpa - bestCpa) / Math.max(bestCpa, 1);
      if (spreadPct >= 0.1) {
        cpaRangeCents = { low: bestCpa, high: worstCpa };
      }
    }
  }

  return {
    isOngoing, horizonDays, horizonSpendCents, dailyCents,
    impressions, clicks, conversions,
    cpaProjectedCents, profitPerSaleCents, roas,
    cpaRangeCents,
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

const SOURCE_NOTES = {
  blot_platform: "Projected from Blot user data",
  blot_platform_relaxed: "Projected from Blot user data (broad match)",
  industry_objective: "Projected from industry benchmarks (2025–2026)",
  industry_external: "Projected from industry benchmarks",
  industry_cross_industry: "Projected from cross-industry estimate",
};

// Table funnel — projected vs actuals as 2 columns with col headers. Honest
// about what's known pre-launch (projections only) vs. post-launch (actuals
// fill in). Profit per sale accented in plum as the headline metric.
// `benchmarks` comes from usePlanDashboardData (cascade-resolved when
// available, legacy industry fallback otherwise).
//
// v5 path (`v5Bands` prop): per-stage rows from expected_funnel_bands[]
// rendered via FunnelBandRow. Dynamic length (5 stages for static, 6 for
// video). Severity util wired but not yet fired in Phase C — Phase D-F
// passes real observed metrics. Per-ad-set bands surface in the drill-in.
export default function FunnelChart({ vm, benchmarks, v5Bands, perAdSetBands, funnelStates }) {
  if (Array.isArray(v5Bands)) return <V5FunnelTable bands={v5Bands} perAdSetBands={perAdSetBands} funnelStates={funnelStates} vm={vm} />;
  if (!vm) return null;
  const p = deriveProjections(vm, benchmarks);
  if (!p) {
    return (
      <div className="rounded-xl border border-slate/15 px-4 py-6 text-center">
        <p className="text-[12px] text-slate">Add your industry in Brand Kit to see projections.</p>
      </div>
    );
  }
  const rows = buildRows(p);
  const sourceNote = SOURCE_NOTES[benchmarks?.source] || "Projected from industry benchmarks";
  const platformDetail =
    benchmarks?.source?.startsWith("blot_platform") && benchmarks.campaignCount
      ? ` (${benchmarks.campaignCount} campaigns)`
      : "";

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
        {sourceNote}{platformDetail}. Actuals fill in after launch.
      </p>
      {p.cpaRangeCents && (
        <p className="text-[11px] text-slate/60 mt-1">
          Honest range given industry CPM variance: cost per sale typically lands{" "}
          <span className="font-medium text-ink/80">{dollars(p.cpaRangeCents.low)}-{dollars(p.cpaRangeCents.high)}</span>.
        </p>
      )}
    </div>
  );
}
