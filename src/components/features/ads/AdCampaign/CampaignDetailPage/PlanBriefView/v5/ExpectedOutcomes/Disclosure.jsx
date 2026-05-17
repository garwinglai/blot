"use client";

import { useState } from "react";

// "Projection math" — collapsed by default. Shows only the CPM/CTR/CVR
// table the per-sale numbers were derived from. Sources and caveats stay
// out of the brief on purpose — founders who want sources open the
// underlying reports themselves.
export default function Disclosure({ outcomes }) {
  const [open, setOpen] = useState(false);
  if (!outcomes) return null;
  const hasRanges = outcomes.cpm_range || outcomes.ctr_range || outcomes.cvr_range;
  if (!hasRanges) return null;

  return (
    <div className="mt-5 border-t border-slate/15">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between py-2.5 text-[12px] text-ink/70 hover:text-ink transition-colors group"
      >
        <span className="font-medium">Projection math</span>
        <Chevron open={open} />
      </button>
      {open && (
        <div className="pb-3 space-y-3">
          <RangesTable outcomes={outcomes} />
          {outcomes.plan_level && outcomes.per_sale && (
            <PlanLevel level={outcomes.plan_level} perSale={outcomes.per_sale} />
          )}
        </div>
      )}
    </div>
  );
}

function Chevron({ open }) {
  return (
    <svg
      width="12" height="12" viewBox="0 0 12 12" fill="none"
      className={`transition-transform ${open ? "rotate-180" : ""} text-ink/50 group-hover:text-ink/80`}
      aria-hidden="true"
    >
      <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function RangesTable({ outcomes }) {
  const rows = [];
  if (outcomes.cpm_range) {
    rows.push({ k: "CPM", v: `${centsToDollars(outcomes.cpm_range.low)} to ${centsToDollars(outcomes.cpm_range.high)}`, hint: "per 1,000 impressions" });
  }
  if (outcomes.ctr_range) {
    rows.push({ k: "CTR", v: `${pct(outcomes.ctr_range.low)} to ${pct(outcomes.ctr_range.high)}`, hint: "click-through rate" });
  }
  if (outcomes.cvr_range) {
    rows.push({ k: "CVR", v: `${pct(outcomes.cvr_range.low)} to ${pct(outcomes.cvr_range.high)}`, hint: "purchase rate" });
  }
  return (
    <div className="overflow-hidden rounded-lg border border-slate/20">
      <table className="w-full">
        <tbody className="divide-y divide-slate/15">
          {rows.map((r) => (
            <tr key={r.k}>
              <td className="px-3 py-2 text-[12px] font-medium text-ink/80 w-12">{r.k}</td>
              <td className="px-3 py-2 text-[12px] text-ink tabular-nums">{r.v}</td>
              <td className="px-3 py-2 text-[12px] text-slate/85 text-right">{r.hint}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PlanLevel({ level, perSale }) {
  const isProfitable = perSale.verdict === "healthy";
  const profitText = isProfitable && level.contribution_low_cents != null && level.contribution_high_cents != null
    ? ` and ${dollarsCompact(level.contribution_low_cents)} to ${dollarsCompact(level.contribution_high_cents)} in profit`
    : !isProfitable
      ? ` at a projected loss`
      : "";
  return (
    <p className="text-[12px] text-ink/70 leading-relaxed">
      <span className="text-ink/85 font-medium">{dollarsCompact(level.total_spend_cents)} over {level.duration_days} {level.duration_days === 1 ? "day" : "days"}</span> projects to <span className="text-ink/85 font-medium">{level.sales_low} to {level.sales_high} sales</span>{profitText}.
    </p>
  );
}

function dollarsCompact(cents) {
  if (cents == null) return "$—";
  const abs = Math.abs(cents);
  const sign = cents < 0 ? "-" : "";
  if (abs % 100 === 0) return `${sign}$${Math.round(abs / 100).toLocaleString()}`;
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

function centsToDollars(cents) {
  if (cents == null) return "$—";
  if (cents % 100 === 0) return `$${Math.round(cents / 100)}`;
  return `$${(cents / 100).toFixed(2)}`;
}

function pct(value) {
  if (value == null) return "—";
  return `${value.toFixed(value < 1 ? 2 : 1)}%`;
}
