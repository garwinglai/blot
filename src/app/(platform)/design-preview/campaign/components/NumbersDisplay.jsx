"use client";

import { fmtCurrency, fmtPct, fmtInt } from "./format";

function statsForObjective(c) {
  const i = c.insights;
  if (c.objective === "Lead Generation") {
    return [
      { value: fmtCurrency(i.cplCents), label: "Cost / lead", sub: c.targets?.cplCents ? `vs ${fmtCurrency(c.targets.cplCents)} target` : "no target set" },
      { value: fmtInt(i.leads), label: "Leads", sub: "lifetime" },
      { value: fmtPct(i.ctrPct), label: "CTR", sub: "click-through rate" },
      { value: c.lifetimeBudgetCents ? `${Math.round((c.spentCents / c.lifetimeBudgetCents) * 100)}%` : `${fmtCurrency(c.spentCents)}`, label: c.lifetimeBudgetCents ? "Of budget" : "Spent", sub: c.totalDays ? `${c.daysRunning} of ${c.totalDays} days` : `day ${c.daysRunning}` },
    ];
  }
  if (c.objective === "Conversions") {
    return [
      { value: i.roas?.toFixed(2) + "×", label: "ROAS", sub: i.revenueCents ? `${fmtCurrency(i.revenueCents)} revenue` : null },
      { value: fmtCurrency(i.cpaCents), label: "Cost / purchase", sub: c.targets?.cpaCents ? `vs ${fmtCurrency(c.targets.cpaCents)}${c.targets.estimated ? " est." : ""}` : "no target" },
      { value: fmtInt(i.purchases), label: "Purchases", sub: "lifetime" },
      { value: fmtPct(i.ctrPct), label: "CTR", sub: null },
    ];
  }
  return [
    { value: fmtCurrency(i.cpcCents), label: "Cost / click", sub: null },
    { value: fmtInt(i.clicks), label: "Clicks", sub: null },
    { value: fmtPct(i.ctrPct), label: "CTR", sub: null },
    { value: fmtCurrency(c.spentCents), label: "Spent", sub: null },
  ];
}

export default function NumbersDisplay({ campaign, variant = "row" }) {
  const stats = statsForObjective(campaign);
  if (variant === "grid") return <Grid stats={stats} />;
  if (variant === "hero") return <Hero stats={stats} />;
  return <Row stats={stats} />;
}

function Row({ stats }) {
  return (
    <div className="grid grid-cols-4 divide-x divide-slate/10 border-y border-slate/10 py-4">
      {stats.map((s, i) => (
        <div key={i} className="px-4 first:pl-0 last:pr-0">
          <div className="text-2xl font-semibold tabular-nums text-ink">{s.value}</div>
          <div className="text-[11px] uppercase tracking-wide text-slate/70 mt-1">{s.label}</div>
          {s.sub && <div className="text-xs text-slate/60 mt-0.5">{s.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function Grid({ stats }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {stats.map((s, i) => (
        <div key={i} className="rounded-xl border border-slate/10 bg-paper px-4 py-3">
          <div className="text-xs uppercase tracking-wide text-slate/70">{s.label}</div>
          <div className="text-2xl font-semibold tabular-nums text-ink mt-1">{s.value}</div>
          {s.sub && <div className="text-[11px] text-slate/60 mt-1">{s.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function Hero({ stats }) {
  const [primary, ...rest] = stats;
  return (
    <div className="space-y-4">
      <div>
        <div className="text-[11px] uppercase tracking-wide text-slate/70">{primary.label}</div>
        <div className="text-5xl font-semibold tabular-nums text-ink leading-none mt-1">{primary.value}</div>
        {primary.sub && <div className="text-xs text-slate mt-1">{primary.sub}</div>}
      </div>
      <div className="grid grid-cols-3 divide-x divide-slate/10">
        {rest.map((s, i) => (
          <div key={i} className="px-4 first:pl-0 last:pr-0">
            <div className="text-lg font-semibold tabular-nums text-ink">{s.value}</div>
            <div className="text-[11px] uppercase tracking-wide text-slate/70 mt-0.5">{s.label}</div>
            {s.sub && <div className="text-[11px] text-slate/60 mt-0.5">{s.sub}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
