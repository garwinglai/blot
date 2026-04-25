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
  // Use a 1-week horizon for ongoing plans (we can confidently project a week
  // of pace), full duration for timeline plans (committed total).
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
  const roas = horizonSpendCents > 0 && cpaProjectedCents
    ? aov / cpaProjectedCents
    : 0;

  return {
    isOngoing,
    horizonDays,
    horizonSpendCents,
    dailyCents,
    impressions,
    clicks,
    conversions,
    cpaProjectedCents,
    cacTargetCents,
    profitPerSaleCents,
    roas,
    ctrPct: benchmarks.ctr_pct,
    cvrPct: benchmarks.conversion_rate_pct,
  };
}

// Returns the funnel-row labels and projected values, branched for ongoing
// vs timeline plans. Centralized so all variants render the same data with
// consistent labels.
function buildRows(p) {
  return [
    {
      label: p.isOngoing ? "Spend per day" : `Spend (${p.horizonDays} days)`,
      projected: p.isOngoing ? `${dollars(p.dailyCents)}/day` : dollars(p.horizonSpendCents),
    },
    { label: "Impressions", projected: fmt(p.impressions) },
    { label: "Clicks", projected: fmt(p.clicks) },
    {
      label: p.isOngoing ? "Sales per week" : "Sales",
      projected: fmt(p.conversions),
    },
    { label: "Cost per sale", projected: dollars(p.cpaProjectedCents) },
    { label: "Profit per sale", projected: dollars(p.profitPerSaleCents), accent: true },
    { label: "Return on ad spend", projected: `${p.roas.toFixed(1)}×` },
  ];
}

export default function FunnelChart({ vm, brandKit, variant = "table" }) {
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

  if (variant === "big-numbers") return <BigNumbers p={p} />;
  if (variant === "hero") return <HeroFunnel p={p} vm={vm} />;
  if (variant === "stepped") return <SteppedFunnel p={p} />;
  return <TableFunnel p={p} />;
}

// ── Variant 1: Table (projected vs actuals as 2 columns with col headers) ─

function TableFunnel({ p }) {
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

// ── Variant 2: Big numbers (4 metric cards, 2x2 grid) ────────────────

function BigNumbers({ p }) {
  const cards = [
    { label: "Cost per sale", value: dollars(p.cpaProjectedCents), sub: p.cacTargetCents != null ? `target ${dollars(p.cacTargetCents)}` : null },
    { label: "Profit per sale", value: dollars(p.profitPerSaleCents), sub: p.profitPerSaleCents != null && p.profitPerSaleCents > 0 ? "after ad cost" : "after ad cost", accent: p.profitPerSaleCents != null && p.profitPerSaleCents > 0 },
    { label: "Return on ad spend", value: `${p.roas.toFixed(1)}×`, sub: p.roas >= 1 ? "above break-even" : "below break-even" },
    { label: p.isOngoing ? "Sales per week" : `Sales over ${p.horizonDays} days`, value: fmt(p.conversions), sub: `from ${fmt(p.clicks)} clicks` },
  ];
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-slate/15 bg-paper px-4 py-3">
            <p className={`text-[24px] font-semibold leading-none ${c.accent ? "text-plum" : "text-ink"}`}>{c.value}</p>
            <p className="text-[10px] uppercase tracking-wide text-slate mt-1.5">{c.label}</p>
            {c.sub && <p className="text-[11px] text-ink/55 mt-0.5">{c.sub}</p>}
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate/60 mt-3">
        Projected from industry benchmarks. Actuals fill in after launch.
      </p>
    </div>
  );
}

// ── Variant 3: Hero (CPA + ROAS dominant, mini-funnel + per-sale strip) ──

function HeroFunnel({ p }) {
  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-4">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-2">Projected outcome</p>
      <div className="grid grid-cols-2 gap-4 mb-3">
        <div>
          <p className="text-[28px] font-semibold text-ink leading-none">{dollars(p.cpaProjectedCents)}</p>
          <p className="text-[11px] uppercase tracking-wide text-slate mt-1">Cost per sale</p>
          {p.cacTargetCents != null && (
            <p className="text-[11px] text-plum mt-0.5">target {dollars(p.cacTargetCents)}</p>
          )}
        </div>
        <div>
          <p className="text-[28px] font-semibold text-plum leading-none">{dollars(p.profitPerSaleCents)}</p>
          <p className="text-[11px] uppercase tracking-wide text-slate mt-1">Profit per sale</p>
          <p className="text-[11px] text-ink/55 mt-0.5">{p.roas.toFixed(1)}× return</p>
        </div>
      </div>
      <div className="flex items-center justify-between text-[12px] text-slate/80 pt-3 border-t border-slate/10">
        <span>{p.isOngoing ? `${dollars(p.dailyCents)}/day` : dollars(p.horizonSpendCents)} spend</span>
        <span className="text-slate/40">→</span>
        <span>{fmt(p.impressions)} impressions</span>
        <span className="text-slate/40">→</span>
        <span>{fmt(p.clicks)} clicks</span>
        <span className="text-slate/40">→</span>
        <span className="text-ink font-medium">{fmt(p.conversions)} sales</span>
      </div>
      <p className="text-[11px] text-slate/60 mt-3">
        Projected from industry benchmarks. Actuals fill in after launch.
      </p>
    </div>
  );
}

// ── Variant 4: Stepped (numbers connected by arrows) ────────────────

function SteppedFunnel({ p }) {
  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-4">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-3">Projected funnel</p>
      <div className="grid grid-cols-4 gap-1 items-end mb-3">
        <Stage value={p.isOngoing ? `${dollars(p.dailyCents)}/d` : dollars(p.horizonSpendCents)} label="Spend" />
        <Stage value={fmt(p.impressions)} label="Impressions" rate={`${p.ctrPct}% click`} />
        <Stage value={fmt(p.clicks)} label="Clicks" rate={`${p.cvrPct}% buy`} />
        <Stage value={fmt(p.conversions)} label="Sales" highlight />
      </div>
      <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate/10">
        <UnitMetric label="Cost per sale" value={dollars(p.cpaProjectedCents)} />
        <UnitMetric label="Profit per sale" value={dollars(p.profitPerSaleCents)} accent />
        <UnitMetric label="ROAS" value={`${p.roas.toFixed(1)}×`} />
      </div>
      <p className="text-[11px] text-slate/60 mt-3">
        Projected from industry benchmarks. Actuals fill in after launch.
      </p>
    </div>
  );
}

function Stage({ value, label, rate, highlight }) {
  return (
    <div className="text-center relative">
      {rate && (
        <div className="absolute -top-2.5 left-full -translate-x-1/2 text-[9px] uppercase tracking-wide text-slate/60 whitespace-nowrap">
          {rate}
        </div>
      )}
      <p className={`text-[15px] font-semibold ${highlight ? "text-plum" : "text-ink"}`}>{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-slate mt-0.5">{label}</p>
    </div>
  );
}

function UnitMetric({ label, value, accent }) {
  return (
    <div>
      <p className={`text-[18px] font-semibold leading-none ${accent ? "text-plum" : "text-ink"}`}>{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-slate mt-1">{label}</p>
    </div>
  );
}
