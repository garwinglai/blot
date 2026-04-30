"use client";

import { fmtCurrency } from "./format";

export default function SettingsStrip({ campaign, variant = "prose" }) {
  if (variant === "pills") return <Pills campaign={campaign} />;
  if (variant === "card") return <Card campaign={campaign} />;
  return <Prose campaign={campaign} />;
}

function Prose({ campaign }) {
  const dur = campaign.totalDays ? `${campaign.daysRunning}/${campaign.totalDays} days` : `${campaign.daysRunning} days`;
  return (
    <p className="text-sm text-slate leading-relaxed">
      <span className="text-ink">{campaign.objective}</span>
      {campaign.optimizationEvent && (
        <> · optimizing for <span className="text-ink">{campaign.optimizationEvent}</span></>
      )}
      {" · "}running <span className="text-ink">{dur}</span>
      {campaign.dailyBudgetCents && (
        <> · <span className="text-ink">{fmtCurrency(campaign.dailyBudgetCents)}/day</span></>
      )}
      {" · "}spent <span className="text-ink">{fmtCurrency(campaign.spentCents)}</span>
      {campaign.source === "imported" && (
        <span className="ml-2 inline-block text-[11px] uppercase tracking-wide text-slate/60 border border-slate/20 rounded px-1.5 py-0.5">
          Imported
        </span>
      )}
    </p>
  );
}

function Pills({ campaign }) {
  const items = [
    campaign.objective,
    campaign.optimizationEvent,
    campaign.totalDays ? `${campaign.daysRunning}/${campaign.totalDays}d` : `${campaign.daysRunning}d`,
    campaign.dailyBudgetCents && `${fmtCurrency(campaign.dailyBudgetCents)}/day`,
    `${fmtCurrency(campaign.spentCents)} spent`,
  ].filter(Boolean);
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((s, i) => (
        <span key={i} className="text-xs text-slate bg-slate/5 border border-slate/10 rounded-full px-2.5 py-1">
          {s}
        </span>
      ))}
      {campaign.source === "imported" && (
        <span className="text-xs text-plum/80 bg-plum/5 border border-plum/15 rounded-full px-2.5 py-1">Imported</span>
      )}
    </div>
  );
}

function Card({ campaign }) {
  const rows = [
    ["Objective", campaign.objective],
    ["Optimization", campaign.optimizationEvent || "—"],
    ["Days running", campaign.totalDays ? `${campaign.daysRunning} of ${campaign.totalDays}` : `${campaign.daysRunning}`],
    ["Daily budget", campaign.dailyBudgetCents ? fmtCurrency(campaign.dailyBudgetCents) : "—"],
    ["Spent", fmtCurrency(campaign.spentCents)],
    ["Source", campaign.source === "imported" ? "Imported from Meta" : "Created in Blot"],
  ];
  return (
    <div className="rounded-xl border border-slate/10 bg-paper px-4 py-3">
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3">
            <span className="text-slate text-xs">{k}</span>
            <span className="text-ink">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
