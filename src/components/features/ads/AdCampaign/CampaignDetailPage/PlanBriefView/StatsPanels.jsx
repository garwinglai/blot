"use client";

// v5 path (`v5` prop carries dashboard.v5): reads
// hypothesis.expected_unit_economics directly. LTV row only when
// non-null. v4 path unchanged when v5 prop absent.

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

function deriveV5Stats(v5) {
  const econ = v5?.hypothesis?.expected_unit_economics;
  if (!econ) return null;
  return {
    aov: econ.aov_cents ?? null,
    margin: econ.margin_percent ?? null,
    grossPerSaleCents: econ.gross_per_sale_cents ?? null,
    targetCpaCents: econ.target_cpa_cents ?? null,
    profitPerSaleCents: econ.expected_profit_per_sale_cents ?? null,
    ltv: econ.ltv_cents ?? null,
    ltvCacRatio: econ.ltv_to_cac_ratio ?? null,
    repeat: null, // v5 economics doesn't carry repeat_rate; cohort lives elsewhere
  };
}

// Per sale + Per customer panels. When no LTV data exists, the cohort panel
// becomes a "connect Shopify" empty state — never shows misleading $0 / 0%.
export default function StatsPanels({ vm, v5 }) {
  const s = v5 ? deriveV5Stats(v5) : deriveStats(vm);
  if (!s) return null;
  const hasCohort = s.ltv != null && s.ltv > 0;

  return (
    <div className="grid grid-cols-2 gap-3">
      <Panel label="Per sale">
        <Row label="Order value" value={fmtDollars(s.aov)} />
        <Row label="Margin" value={fmtPercent(s.margin != null ? s.margin / 100 : null)} />
        <Row label="Gross per sale" value={fmtDollars(s.grossPerSaleCents)} />
        {v5 && s.targetCpaCents != null && (
          <Row label="Target CPA" value={fmtDollars(s.targetCpaCents)} />
        )}
        {v5 && s.profitPerSaleCents != null && (
          <Row label="Profit per sale" value={fmtDollars(s.profitPerSaleCents)} accent />
        )}
      </Panel>
      {hasCohort ? (
        <Panel label="Per customer">
          <Row label="Lifetime value" value={fmtDollars(s.ltv)} />
          {s.ltvCacRatio != null && (
            <Row label="LTV / CAC" value={`${s.ltvCacRatio.toFixed(1)}×`} />
          )}
          {s.repeat != null && <Row label="Buy again" value={fmtPercent(s.repeat)} />}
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
