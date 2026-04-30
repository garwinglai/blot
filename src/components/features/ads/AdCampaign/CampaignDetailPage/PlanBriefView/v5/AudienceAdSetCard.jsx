"use client";

// One v5 audience.ad_sets[] entry. Renders role, budget split, key
// targeting facts, and optimization event. Per-ad-set funnel band
// differences surface in the FunnelChart drill-in (BandSourceDrillIn),
// not here — keeps this card scannable.

const ROLE_LABEL = {
  prospecting: "Prospecting",
  retention: "Retention",
};

function describeTargeting(t) {
  if (!t) return "—";
  const parts = [];
  if (t.advantage_plus_audience) parts.push("Advantage+ Audience");
  if (t.lookalike_signal?.enabled) parts.push(`${t.lookalike_signal.size_pct ?? 1}% LAL signal`);
  if (Array.isArray(t.exclusions) && t.exclusions.length > 0) {
    parts.push(`Excl: ${t.exclusions.join(", ")}`);
  }
  if (t.age_range?.min != null && t.age_range?.max != null) {
    parts.push(`Age ${t.age_range.min}–${t.age_range.max}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "—";
}

export default function AudienceAdSetCard({ adSet, index }) {
  if (!adSet) return null;
  const role = ROLE_LABEL[adSet.role] || adSet.role || `Set ${index + 1}`;
  return (
    <div className="rounded-md border border-slate/10 bg-paper px-3 py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-medium text-ink">{role}</p>
        <p className="text-[11px] tabular-nums text-slate">{adSet.budget_split_pct ?? 0}% budget</p>
      </div>
      <p className="text-[12px] text-ink/65 mt-1 leading-relaxed">{describeTargeting(adSet.targeting)}</p>
      {adSet.optimization_event && (
        <p className="text-[11px] text-slate/65 mt-1">Optimizes for {adSet.optimization_event}</p>
      )}
    </div>
  );
}
