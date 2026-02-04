"use client";

import { formatCurrency, FrequencyBadge, RowFunnel } from "../shared";

const GENDER_LABELS = { 1: "Male", 2: "Female" };

function targetingOneLiner(targeting) {
  if (!targeting) return null;
  const age = `${targeting.ageMin ?? 18}-${targeting.ageMax ?? 65}`;
  const genders = (targeting.genders || []).map((g) => GENDER_LABELS[g] || g);
  const genderStr = genders.length ? genders.join(", ") : "All genders";
  const locs = (targeting.locations || [])
    .slice(0, 4)
    .map((l) => l.value || l.key || l.name)
    .filter(Boolean);
  const locStr = locs.length ? locs.join(", ") : null;
  const parts = [age, genderStr];
  if (locStr) parts.push(locStr);
  return parts.join(" · ");
}

function Metric({ label, value, valueClass = "text-ink" }) {
  return (
    <div>
      <p className="text-[10px] text-slate/80 uppercase tracking-wide">{label}</p>
      <p className={`text-sm font-medium tabular-nums ${valueClass}`}>{value}</p>
    </div>
  );
}

export default function AdSetCard({ adset, isTop }) {
  const { insights } = adset;
  const statusColor = adset.status === "Active" ? "text-emerald-600" : "text-amber-600";
  const targetingLine = targetingOneLiner(adset.targeting);

  return (
    <article className="rounded-xl border border-slate/10 bg-white/50 p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {isTop && <span title="Top performer">🏆</span>}
            <h3 className="font-medium text-ink truncate">{adset.name}</h3>
          </div>
          {adset.optimizationGoalDisplay && (
            <p className="text-[10px] text-slate/70 mt-0.5">{adset.optimizationGoalDisplay}</p>
          )}
          {targetingLine && (
            <p className="text-[10px] text-slate/60 mt-0.5 truncate" title="Targeting">{targetingLine}</p>
          )}
        </div>
        <div className="shrink-0 flex flex-col items-end gap-0.5">
          <span className={`text-xs font-medium ${statusColor}`}>{adset.status}</span>
          <p className="text-sm text-ink tabular-nums mt-2">
            <span className="text-[10px] text-slate/80 uppercase tracking-wide">Spend: </span>
            <span className="font-semibold">{formatCurrency(insights?.spend)}</span>
          </p>
        </div>
      </div>

      <div className="flex gap-6">
        <div className="flex-1 grid grid-cols-2 gap-3 items-start">
          <Metric label="Cost/Result" value={formatCurrency(insights?.costPerResult)} />
          <div>
            <p className="text-[10px] text-slate/80 uppercase tracking-wide">Frequency</p>
            <span className="text-sm font-medium">
              <FrequencyBadge frequency={insights?.frequency} />
            </span>
          </div>
          <Metric
            label="Results %"
            value={
              insights?.clicks > 0 && insights?.conversions != null
                ? `${((insights.conversions / insights.clicks) * 100).toFixed(1)}%`
                : "—"
            }
            valueClass="text-slate"
          />
          <Metric
            label="CTR %"
            value={insights?.ctr ? `${insights.ctr.toFixed(2)}%` : "—"}
            valueClass="text-slate"
          />
        </div>
        <div className="flex-1 min-w-0 w-full">
          <RowFunnel insights={insights} />
        </div>
      </div>
    </article>
  );
}
