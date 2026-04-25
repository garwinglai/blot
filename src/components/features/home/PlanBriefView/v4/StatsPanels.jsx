"use client";

function fmtDollars(cents) {
  if (cents == null) return "—";
  if (cents >= 100000) return `$${(cents / 100000).toFixed(1)}k`;
  return `$${Math.round(cents / 100)}`;
}

function fmtPercent(rate) {
  if (rate == null) return "—";
  return `${Math.round(rate * 100)}%`;
}

function deriveStats(vm) {
  if (!vm) return null;
  const econ = vm.economics;
  const cohort = vm.cohort;
  const aov = econ.aovCents;
  const margin = econ.marginPercent;
  const grossPerSaleCents = aov && margin != null ? Math.round(aov * (margin / 100)) : null;
  return {
    aov,
    margin,
    grossPerSaleCents,
    ltv: cohort.avgLtvCents,
    repeat: cohort.repeatRate,
  };
}

// Per sale + Per customer panels. When no LTV data exists, the cohort panel
// becomes a "connect Shopify" empty state — never shows misleading $0 / 0%.
export default function StatsPanels({ vm }) {
  const s = deriveStats(vm);
  if (!s) return null;
  const hasCohort = s.ltv != null && s.ltv > 0;

  return (
    <div className="grid grid-cols-2 gap-3">
      <Panel label="Per sale">
        <Row label="Order value" value={fmtDollars(s.aov)} />
        <Row label="Margin" value={fmtPercent(s.margin != null ? s.margin / 100 : null)} />
        <Row label="Gross per sale" value={fmtDollars(s.grossPerSaleCents)} />
      </Panel>
      {hasCohort ? (
        <Panel label="Per customer">
          <Row label="Lifetime value" value={fmtDollars(s.ltv)} />
          <Row label="Buy again" value={fmtPercent(s.repeat)} />
        </Panel>
      ) : (
        <EmptyCohortPanel />
      )}
    </div>
  );
}

function Panel({ label, children }) {
  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-2">{label}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function Row({ label, value, accent }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[12px] text-ink/65">{label}</span>
      <span className={`text-[12px] font-medium tabular-nums ${accent ? "text-plum/85" : "text-ink/85"}`}>{value}</span>
    </div>
  );
}

function EmptyCohortPanel() {
  return (
    <div className="rounded-xl border border-slate/15 border-dashed bg-paper px-4 py-3 flex flex-col">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-1.5">Per customer</p>
      <p className="text-[12px] text-ink/60 leading-relaxed">
        Connect Shopify to factor in customer LTV and repeat rate. They often justify a higher CAC.
      </p>
    </div>
  );
}
